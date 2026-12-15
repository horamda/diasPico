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
from app.services.rechazos_metricas import RECHAZO_TOTAL_FLAG as V_RECHAZO_TOTAL_FLAG, COMPROBANTE_KEY, DOCUMENTO_VALIDO


MESES = ('Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
         'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre')
METRICAS = (
    ('hl', 'Hectolitros', '#,##0.000'),
    ('pedidos', 'Clientes/día', '#,##0'),
    ('importe', 'Importe neto', '"$" #,##0.00'),
    ('bultos', 'Bultos', '#,##0.00'),
    ('comprobantes', 'Comprobantes distintos por sucursal', '#,##0'),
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
        sumas.append(f'SUM(CASE WHEN computa AND completo THEN '
                     f'COALESCE({rechazado},0) ELSE 0 END) AS {key}_completo')
        for tipo, condicion in (('parcial', 'NOT completo'), ('acumulado', 'completo IS NOT NULL'),
                                ('revision', 'completo IS NULL')):
            sumas.append(f'SUM(CASE WHEN computa AND {condicion} THEN '
                         f'COALESCE({rechazado},0) ELSE 0 END) AS {key}_{tipo}')
    for key, campo in (('pedidos', 'pedido_key'), ('comprobantes', 'comprobante_key')):
        for tipo, condicion in (('parcial', 'NOT completo'), ('acumulado', 'completo IS NOT NULL')):
            sumas.append(f'COUNT(DISTINCT CASE WHEN computa AND {condicion} THEN {campo} END) AS {key}_{tipo}')
    sumas.append('COUNT(DISTINCT CASE WHEN computa AND completo IS NULL THEN pedido_key END) AS pedidos_revision')
    with pg_cursor() as cur:
        cur.execute(f"""
            WITH base AS (
                SELECT v.*, COALESCE(NULLIF(TRIM(v.sucursal),''),'1') AS suc,
                       {rec.PEDIDO_KEY} AS pedido_key,
                       {COMPROBANTE_KEY} AS comprobante_key,
                       NOT {DOCUMENTO_VALIDO} AS sin_identidad,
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
                   COUNT(DISTINCT comprobante_key) AS comprobantes,
                   COUNT(DISTINCT CASE WHEN computa AND completo THEN comprobante_key END) AS comprobantes_completo,
                   COUNT(DISTINCT CASE WHEN computa AND completo IS NULL THEN comprobante_key END) AS comprobantes_revision,
                   COUNT(*) FILTER (WHERE sin_identidad) AS lineas_sin_comprobante,
                   COUNT(*) FILTER (WHERE importe_neto IS NULL) AS importes_faltantes,
                   COUNT(*) FILTER (WHERE computa AND completo AND importe_neto_rechazado IS NULL) AS rechazos_importe_faltantes,
                   COUNT(*) FILTER (WHERE computa AND completo IS NOT NULL AND importe_neto_rechazado IS NULL) AS rechazos_importe_acumulado_faltantes,
                   {', '.join(sumas)}
            FROM alcances
            GROUP BY GROUPING SETS ((fecha, suc, alcance), (suc, alcance))
            ORDER BY suc, alcance, fecha
        """, {'desde': inicio, 'hasta': fin, 'sucursal': sucursal})
        result = [dict(r) for r in cur.fetchall()]
        acumulados = [r for r in result if r['fecha'] is None and r['alcance'] == 'todos']
        rows = [r for r in result if r['fecha'] is not None]
    # Incluye sucursales históricas con datos aunque ya no figuren en el catálogo.
    ids = sorted(set(nombres) | {r['sucursal'] for r in rows}) if sucursal == 'TODAS' else [sucursal]
    return {'inicio': inicio, 'fin': fin, 'sucursales': [
        {'id': sid, 'nombre': nombres.get(sid, f'Sucursal {sid}'),
         'acumulado_todos': next((r for r in acumulados if r['sucursal'] == sid), {}),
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
        _texto(main, 2, 'Sólo rechazos completos de motivos computables. Clientes contados por día y sucursal.')
        _texto(main, 3, 'Clasificación única por comprobante y sucursal. Ver conteos de comprobantes en Detalle.')
        _texto(main, 4, 'Porcentajes mensuales sobre totales. Sin denominador, porcentaje vacío. Ver hoja Detalle.')
        _texto(detail, 1, 'DETALLE DE RECHAZOS COMPLETOS — ' + titulo, last=4, fill='BFD8CC')
        _texto(detail, 2, 'Fuente: ventas_detalle, artículos y configuración actual de motivos. Mercadería; sin remitos/comodatos.', last=4)
        _texto(detail, 3, 'Sólo comprobantes clasificados completos. Clientes/día y comprobantes se muestran por separado.', last=4)
        _texto(detail, 4, 'Los porcentajes usan el volumen, los clientes y el importe del período como base. Días sin registros: cero.', last=4)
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
                _texto(detail, header, f'{label} / {metric}', last=4, fill='BFD8CC')
                detail.row_dimensions[header].height = 30
                header += 1
                headers = ['Fecha', metric, 'Rechazo completo', '% completo']
                for col, text in enumerate(headers, 1):
                    detail.cell(header, col, text)
                first = header + 1
                for day in range(1, fin.day + 1):
                    row = header + day
                    fecha = inicio.replace(day=day)
                    values = lookup.get((scope, fecha), {})
                    detail.cell(row, 1, fecha).number_format = 'dd/mm/yyyy'
                    for col, field in ((2, key), (3, key + '_completo')):
                        detail.cell(row, col, values.get(field) or 0).number_format = fmt
                    _ratio(detail, row, 4, 'C', 'B')
                    if scope == 'app':
                        refs[key, day] = row
                total = header + fin.day + 1
                detail.cell(total, 1, 'TOTALES')
                for col in (2, 3):
                    letter = get_column_letter(col)
                    detail.cell(total, col, f'=SUM({letter}{first}:{letter}{total-1})').number_format = fmt
                _ratio(detail, total, 4, 'C', 'B')
                _estilo_tabla(detail, header, total, 4)
                header = total + 3

        issues = {k: sum(r.get(k, 0) for r in suc['datos'] if r['alcance'] == 'app')
                  for k in ('importes_faltantes', 'rechazos_importe_faltantes', 'comprobantes_revision', 'lineas_sin_comprobante')}
        _texto(detail, header, 'Calidad de datos (computables): ' +
               f"{issues['importes_faltantes']} importes netos faltantes; " +
               f"{issues['rechazos_importe_faltantes']} importes de rechazo completo faltantes; " +
               f"{issues['comprobantes_revision']} comprobantes en revisión (excluidos de completos); " +
               f"{issues['lineas_sin_comprobante']} líneas sin identificación de comprobante.", last=4)
        detail.row_dimensions[header].height = 32
        if any(issues.values()):
            _texto(main, 5, 'ATENCIÓN: datos faltantes o comprobantes en revisión. Ver calidad de datos en Detalle.', fill='FFD6A0')
        elif not suc['datos']:
            _texto(main, 5, 'Sin registros para esta sucursal y mes.', fill='FFD6A0')
        main_headers = ['Fecha', 'Hectolitros', 'HL rechazo completo', '% HL rechazo completo',
                        'Clientes/día', 'Clientes/día con rechazo completo', '% clientes/día rechazo completo',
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
        _configurar(detail, 4)
        for col, width in (('A', 18), ('B', 32), ('C', 32), ('D', 24)):
            detail.column_dimensions[col].width = width
        main.column_dimensions['H'].width = 23
        main.column_dimensions['I'].width = 23
        main.print_title_rows = '1:6'
        main.page_setup.fitToHeight = 1
        main.auto_filter.ref = f'A6:J{total-1}'
        detail.freeze_panes = 'B8'
        _agregar_acumulado(wb, suc, titulo, suffix)
    wb.active = 0
    return wb


def _agregar_acumulado(wb, suc, titulo, suffix):
    ws = wb.create_sheet('Acumulado todos' + suffix)
    values = suc.get('acumulado_todos') or {}
    _texto(ws, 1, 'ACUMULADO MENSUAL — TODOS LOS MOTIVOS — ' + titulo, last=7, fill='BFD8CC')
    _texto(ws, 2, 'Incluye motivos habilitados y deshabilitados. Sólo mercadería; sin remitos ni COMOD.', last=7)
    _texto(ws, 3, 'Acumulado: completos y parciales. Comprobantes y clientes/día contados sin duplicar dentro del mes y sucursal.', last=7)
    _texto(ws, 4, 'Un cliente/día puede tener comprobantes de ambos tipos: sus conteos no se suman. En revisión se informa aparte y no integra el acumulado.', last=7)
    issues = any(values.get(k) for k in ('comprobantes_revision', 'lineas_sin_comprobante', 'importes_faltantes', 'rechazos_importe_acumulado_faltantes'))
    if not values:
        _texto(ws, 5, 'Sin registros para esta sucursal y mes.', last=7, fill='FFD6A0')
    elif issues:
        _texto(ws, 5, f"ATENCIÓN: {values.get('comprobantes_revision', 0)} comprobantes en revisión; "
               f"{values.get('lineas_sin_comprobante', 0)} líneas sin identificación; "
               f"{values.get('importes_faltantes', 0)} importes netos faltantes; "
               f"{values.get('rechazos_importe_acumulado_faltantes', 0)} importes de rechazo faltantes.", last=7, fill='FFD6A0')
    headers = ['Indicador', 'Base del mes', 'Completos', 'Parciales', 'Acumulado sin duplicar', '% acumulado / base', 'En revisión (excluido)']
    for col, label in enumerate(headers, 1):
        ws.cell(6, col, label)
    for row, (key, label, fmt) in enumerate(METRICAS, 7):
        ws.cell(row, 1, label)
        for col, field in ((2, key), (3, key + '_completo'), (4, key + '_parcial'),
                           (5, key + '_acumulado'), (7, key + '_revision')):
            ws.cell(row, col, values.get(field) or 0).number_format = fmt
        _ratio(ws, row, 6, 'E', 'B')
    _estilo_tabla(ws, 6, 11, 7)
    _configurar(ws, 7)
    ws.column_dimensions['A'].width = 38
    for col in ('B', 'C', 'D', 'E', 'G'):
        ws.column_dimensions[col].width = 24
    for row in range(1, 6):
        ws.row_dimensions[row].height = 34
    ws.page_setup.fitToHeight = 1


def export_mensual(mes, sucursal='TODAS'):
    data = get_datos(mes, sucursal)
    wb = build_workbook(data)
    stream = BytesIO()
    wb.save(stream)
    stream.seek(0)
    safe_sucursal = re.sub(r'[^a-zA-Z0-9_-]', '_', sucursal)
    return stream, f'rechazos_{mes}_{safe_sucursal}.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
