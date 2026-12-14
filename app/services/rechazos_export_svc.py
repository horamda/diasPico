"""Exportación mensual: completos computables y detalle para conciliación."""

import calendar
import re
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.pagebreak import Break
from openpyxl.worksheet.page import PageMargins

from app.database import pg_cursor
from app.services import rechazos_svc as rec, sucursales_svc
from app.services.pico_svc import V_RECHAZO_TOTAL_FLAG


MESES = ('Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
         'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre')
METRICAS = (
    ('hl', 'Hectolitros', '#,##0.000'),
    ('pedidos', 'Pedidos (cliente/día)', '#,##0'),
    ('importe', 'Importe neto', '"$" #,##0.00'),
    ('bultos', 'Bultos', '#,##0.00'),
)


def _periodo(mes):
    if not re.fullmatch(r'\d{4}-\d{2}', mes or ''):
        raise ValueError('mes debe tener formato YYYY-MM')
    inicio = date.fromisoformat(mes + '-01')
    return inicio, inicio.replace(day=calendar.monthrange(inicio.year, inicio.month)[1])


def get_datos(mes, sucursal='TODAS'):
    inicio, fin = _periodo(mes)
    sucursales = sucursales_svc.listar()
    nombres = {str(s['id']): s['nombre'] for s in sucursales}
    if sucursal != 'TODAS' and sucursal not in nombres:
        raise ValueError('Sucursal desconocida')
    rec.ensure_table()
    rec.ensure_ventas_detalle_table()
    rec.ensure_articulos_table()
    # Los dos alcances conservan mercadería y exclusión de remitos/comodatos.
    # "todos" sólo omite el filtro de motivos para facilitar la conciliación.
    fisico = ('(COALESCE(v.bultos_rechazados,0)>0 OR '
              'COALESCE(v.unidad_medida_rechazado,0)>0 OR '
              'COALESCE(v.unidad_paquete_rechazado,0)>0)')
    sumas = []
    for key, campo, rechazado in (
        ('hl', 'unidad_medida', 'unidad_medida_rechazado'),
        ('importe', 'importe_neto', 'importe_neto_rechazado'),
        ('bultos', 'bultos', 'bultos_rechazados'),
    ):
        sumas.append(f'SUM(COALESCE({campo},0)) AS {key}')
        for tipo, flag in (('completo', 'completo'), ('parcial', 'NOT completo')):
            sumas.append(f'SUM(CASE WHEN computa AND {flag} THEN '
                         f'COALESCE({rechazado},0) ELSE 0 END) AS {key}_{tipo}')
    with pg_cursor() as cur:
        cur.execute(f"""
            WITH base AS (
                SELECT v.*, COALESCE(NULLIF(TRIM(v.sucursal),''),'1') AS suc,
                       {rec.PEDIDO_KEY} AS pedido_key,
                       {fisico} AS fisico, {rec.IS_REC} AS computable,
                       {V_RECHAZO_TOTAL_FLAG} AS completo
                FROM ventas_detalle v
                LEFT JOIN articulos a ON a.id_articulo = v.id_articulo
                {rec.REC_JOIN}
                WHERE v.fecha BETWEEN %(desde)s AND %(hasta)s
                  {rec._suc_filter(sucursal)}
                  AND {rec.IS_MERCADERIA} AND {rec.NOT_REMITO}
            ), alcances AS (
                SELECT base.*, alcance,
                       CASE WHEN alcance='app' THEN computable ELSE fisico END AS computa
                FROM base CROSS JOIN (VALUES ('app'), ('todos')) AS scopes(alcance)
            )
            SELECT fecha, suc AS sucursal, alcance, COUNT(*) AS lineas,
                   COUNT(DISTINCT pedido_key) AS pedidos,
                   COUNT(DISTINCT CASE WHEN computa AND completo THEN pedido_key END) AS pedidos_completo,
                   COUNT(DISTINCT CASE WHEN computa AND NOT completo THEN pedido_key END) AS pedidos_parcial,
                   COUNT(DISTINCT CASE WHEN computa THEN pedido_key END) AS pedidos_ambos,
                   COUNT(*) FILTER (WHERE importe_neto IS NULL) AS importes_faltantes,
                   COUNT(*) FILTER (WHERE computa AND importe_neto_rechazado IS NULL) AS rechazos_importe_faltantes,
                   COUNT(*) FILTER (WHERE computa AND NULLIF(TRIM(rechazo_total),'') IS NULL) AS marcas_faltantes,
                   {', '.join(sumas)}
            FROM alcances GROUP BY fecha, suc, alcance ORDER BY suc, alcance, fecha
        """, {'desde': inicio, 'hasta': fin, 'sucursal': sucursal})
        rows = [dict(r) for r in cur.fetchall()]
    # Incluye sucursales históricas con datos aunque ya no figuren en el catálogo.
    ids = sorted(set(nombres) | {r['sucursal'] for r in rows}) if sucursal == 'TODAS' else [sucursal]
    return {'inicio': inicio, 'fin': fin, 'sucursales': [
        {'id': sid, 'nombre': nombres.get(sid, f'Sucursal {sid}'),
         'datos': [r for r in rows if r['sucursal'] == sid]} for sid in ids
    ]}


def _texto(ws, row, text, last=10, fill=None):
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=last)
    cell = ws.cell(row, 1, text)
    cell.data_type = 's'
    cell.alignment = Alignment(vertical='center', wrap_text=True)
    cell.font = Font(name='Calibri', size=10, bold=bool(fill))
    if fill:
        cell.fill = PatternFill('solid', fgColor=fill)


def _estilo_tabla(ws, header, end, cols):
    thin = Side(style='thin', color='A4B8B0')
    for row in ws.iter_rows(min_row=header, max_row=end, max_col=cols):
        for cell in row:
            cell.font = Font(name='Calibri', size=10, bold=cell.row in (header, end))
            cell.alignment = Alignment(vertical='center', horizontal='center' if cell.row == header else 'right',
                                       wrap_text=cell.row == header)
            cell.border = Border(bottom=thin)
            color = 'FFF36A' if cell.row in (header, end) else ('E8F0EB' if cell.row % 2 == 0 else 'F5F8F6')
            cell.fill = PatternFill('solid', fgColor=color)
        ws.row_dimensions[row[0].row].height = 18
    ws.row_dimensions[header].height = 44
    ws.row_dimensions[end].height = 23


def _ratio(ws, row, target, numerator, denominator):
    ws.cell(row, target, f'=IF({denominator}{row}=0,"",{numerator}{row}/{denominator}{row})')
    ws.cell(row, target).number_format = '0.00%'


def _configurar(ws, last):
    ws.sheet_view.showGridLines = False
    ws.freeze_panes = 'B7'
    for col in range(1, last + 1):
        ws.column_dimensions[get_column_letter(col)].width = 18 if col > 1 else 16
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.paperSize = ws.PAPERSIZE_A3
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins = PageMargins(left=0.25, right=0.25, top=0.25, bottom=0.25, header=0.1, footer=0.1)
    ws.print_options.horizontalCentered = True
    ws.print_area = f'A1:{get_column_letter(last)}{ws.max_row}'


def build_workbook(data):
    wb = Workbook()
    wb.remove(wb.active)
    inicio, fin = data['inicio'], data['fin']
    periodo = f'{MESES[inicio.month - 1]} {inicio.year}'
    if not data['sucursales']:
        raise ValueError('No hay sucursales para exportar')
    for index, suc in enumerate(data['sucursales'], 1):
        # Nombres de hoja controlados: no dependen de texto libre del catálogo.
        suffix = '' if len(data['sucursales']) == 1 else f' {index}'
        main = wb.create_sheet('Rechazos completos' + suffix)
        detail = wb.create_sheet('Detalle' + suffix)
        titulo = f"{periodo} — {suc['nombre']} ({suc['id']})"
        _texto(main, 1, 'EVOLUCIÓN DE RECHAZOS — ' + titulo, fill='BFD8CC')
        _texto(main, 2, 'Sólo rechazos completos de motivos computables. Pedidos = clientes distintos por día.')
        _texto(main, 3, 'La marca completo corresponde a cada línea; no implica rechazo de toda la compra del cliente.')
        _texto(main, 4, 'Porcentajes mensuales sobre totales. Sin denominador, porcentaje vacío. Ver hoja Detalle.')
        _texto(detail, 1, 'DETALLE Y CONCILIACIÓN — ' + titulo, last=9, fill='BFD8CC')
        _texto(detail, 2, 'Fuente: ventas_detalle, artículos y configuración actual de motivos. Mercadería; sin remitos/comodatos.', last=9)
        _texto(detail, 3, 'Consolidado de clientes sin duplicados. Coinciden = clientes/día presentes en completos y parciales.', last=9)
        _texto(detail, 4, 'Clasificación de la app: marca afirmativa = completo; las demás = parcial. Días sin registros: cero.', last=9)
        for ws in (main, detail):
            for r in range(1, 5):
                ws.row_dimensions[r].height = 30

        lookup = {(r['alcance'], r['fecha']): r for r in suc['datos']}
        refs = {}
        header = 6
        for scope, label in (('app', 'MOTIVOS COMPUTABLES — mismo criterio de la app'),
                             ('todos', 'TODOS LOS MOTIVOS — incluye excluidos; sólo conciliación')):
            for key, metric, fmt in METRICAS:
                if header > 6:
                    detail.row_breaks.append(Break(id=header - 1))
                _texto(detail, header, f'{label} / {metric}', last=9, fill='BFD8CC')
                header += 1
                headers = ['Fecha', metric, 'Rechazo completo', '% completo', 'Rechazo parcial',
                           '% parcial', 'Consolidado rechazado', '% consolidado',
                           'Coinciden (cliente/día)' if key == 'pedidos' else '']
                for col, text in enumerate(headers, 1):
                    detail.cell(header, col, text)
                first = header + 1
                for day in range(1, fin.day + 1):
                    row = header + day
                    fecha = inicio.replace(day=day)
                    values = lookup.get((scope, fecha), {})
                    detail.cell(row, 1, fecha).number_format = 'dd/mm/yyyy'
                    for col, field in ((2, key), (3, key + '_completo'), (5, key + '_parcial')):
                        detail.cell(row, col, values.get(field) or 0).number_format = fmt
                    detail.cell(row, 7, (values.get('pedidos_ambos') or 0) if key == 'pedidos'
                                else f'=C{row}+E{row}').number_format = fmt
                    if key == 'pedidos':
                        detail.cell(row, 9, f'=C{row}+E{row}-G{row}').number_format = '#,##0'
                    for target, numerator in ((4, 'C'), (6, 'E'), (8, 'G')):
                        _ratio(detail, row, target, numerator, 'B')
                    if scope == 'app':
                        refs[key, day] = row
                total = header + fin.day + 1
                detail.cell(total, 1, 'TOTALES')
                for col in (2, 3, 5, 7, 9) if key == 'pedidos' else (2, 3, 5, 7):
                    letter = get_column_letter(col)
                    detail.cell(total, col, f'=SUM({letter}{first}:{letter}{total-1})').number_format = fmt
                for target, numerator in ((4, 'C'), (6, 'E'), (8, 'G')):
                    _ratio(detail, total, target, numerator, 'B')
                _estilo_tabla(detail, header, total, 9)
                header = total + 3

        issues = {k: sum(r.get(k, 0) for r in suc['datos'] if r['alcance'] == 'app')
                  for k in ('importes_faltantes', 'rechazos_importe_faltantes', 'marcas_faltantes')}
        _texto(detail, header, 'Calidad de datos (computables): ' +
               f"{issues['importes_faltantes']} importes netos faltantes; " +
               f"{issues['rechazos_importe_faltantes']} importes rechazados faltantes; " +
               f"{issues['marcas_faltantes']} marcas vacías.", last=9)
        detail.row_dimensions[header].height = 32
        if any(issues.values()):
            _texto(main, 5, 'ATENCIÓN: hay datos faltantes; las sumas usan cero para importes vacíos. Ver Detalle.', fill='FFD6A0')
        elif not suc['datos']:
            _texto(main, 5, 'Sin registros para esta sucursal y mes.', fill='FFD6A0')
        main_headers = ['Fecha', 'Hectolitros', 'HL rechazo completo', '% HL rechazo completo',
                        'Pedidos (cliente/día)', 'Pedidos con rechazo completo', '% pedidos rechazo completo',
                        'Importe neto', 'Importe neto rechazo completo', '% importe rechazo completo']
        for col, text in enumerate(main_headers, 1):
            main.cell(6, col, text)
        for day in range(1, fin.day + 1):
            row = 6 + day
            main.cell(row, 1, inicio.replace(day=day)).number_format = 'dd/mm/yyyy'
            for (key, _, fmt), base_col in zip(METRICAS[:3], (2, 5, 8)):
                source_row = refs[key, day]
                for offset, source_col in ((0, 'B'), (1, 'C')):
                    main.cell(row, base_col + offset, f"='{detail.title}'!{source_col}{source_row}").number_format = fmt
                _ratio(main, row, base_col + 2, get_column_letter(base_col + 1), get_column_letter(base_col))
        total = fin.day + 7
        main.cell(total, 1, 'TOTALES')
        for col in (2, 3, 5, 6, 8, 9):
            letter = get_column_letter(col)
            main.cell(total, col, f'=SUM({letter}7:{letter}{total-1})').number_format = main.cell(7, col).number_format
        for target, numerator, denominator in ((4, 'C', 'B'), (7, 'F', 'E'), (10, 'I', 'H')):
            _ratio(main, total, target, numerator, denominator)
        _estilo_tabla(main, 6, total, 10)
        _configurar(main, 10)
        _configurar(detail, 9)
        main.column_dimensions['H'].width = 23
        main.column_dimensions['I'].width = 23
        main.print_title_rows = '1:6'
        main.page_setup.fitToHeight = 1
        main.auto_filter.ref = f'A6:J{total-1}'
        detail.freeze_panes = 'B8'
    wb.active = 0
    return wb


def export_mensual(mes, sucursal='TODAS'):
    data = get_datos(mes, sucursal)
    wb = build_workbook(data)
    stream = BytesIO()
    wb.save(stream)
    stream.seek(0)
    safe_sucursal = re.sub(r'[^a-zA-Z0-9_-]', '_', sucursal)
    return stream, f'rechazos_{mes}_{safe_sucursal}.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
