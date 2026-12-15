"""Exportación mensual: completos y parciales logísticos; acumulado de todos los motivos."""

import calendar
import re
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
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
                   COUNT(*) FILTER (WHERE computa AND NOT completo AND importe_neto_rechazado IS NULL) AS rechazos_importe_parcial_faltantes,
                   COUNT(*) FILTER (WHERE computa AND completo IS NOT NULL AND importe_neto_rechazado IS NULL) AS rechazos_importe_acumulado_faltantes,
                   {', '.join(sumas)}
            FROM alcances
            GROUP BY GROUPING SETS ((fecha, suc, alcance), (suc, alcance))
            ORDER BY suc, alcance, fecha
        """, {'desde': inicio, 'hasta': fin, 'sucursal': sucursal})
        result = [dict(r) for r in cur.fetchall()]
        acumulados = [r for r in result if r['fecha'] is None]
        rows = [r for r in result if r['fecha'] is not None]
    # Incluye sucursales históricas con datos aunque ya no figuren en el catálogo.
    ids = sorted(set(nombres) | {r['sucursal'] for r in rows}) if sucursal == 'TODAS' else [sucursal]
    return {'inicio': inicio, 'fin': fin, 'sucursales': [
        {'id': sid, 'nombre': nombres.get(sid, f'Sucursal {sid}'),
         'acumulado_todos': next((r for r in acumulados if r['sucursal'] == sid and r['alcance'] == 'todos'), {}),
         'acumulado_app': next((r for r in acumulados if r['sucursal'] == sid and r['alcance'] == 'app'), {}),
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
        suffix = '' if len(data['sucursales']) == 1 else f' {index}'
        titulo = f"{periodo} — {suc['nombre']} ({suc['id']})"
        _agregar_logisticos(wb, suc, inicio, fin, titulo, suffix, 'completo')
        _agregar_logisticos(wb, suc, inicio, fin, titulo, suffix, 'parcial')
        _agregar_acumulado(wb, suc, titulo, suffix)
    wb.active = 0
    return wb


def _agregar_logisticos(wb, suc, inicio, fin, titulo, suffix, tipo):
    nombre = 'Completos' if tipo == 'completo' else 'Parciales'
    ws = wb.create_sheet(nombre + ' logísticos' + suffix)
    last = 1 + len(METRICAS) * 3
    _texto(ws, 1, f'RECHAZOS {nombre.upper()} — MOTIVOS LOGÍSTICOS — {titulo}', last=last, fill='BFD8CC')
    _texto(ws, 2, f'Sólo rechazos {nombre.lower()} con motivos habilitados para logística. Mercadería; sin remitos ni COMOD.', last=last)
    _texto(ws, 3, 'Clasificación única por comprobante y sucursal. Clientes/día y comprobantes se cuentan por separado.', last=last)
    _texto(ws, 4, 'Porcentajes mensuales sobre totales. Los comprobantes en revisión no se incluyen. El acumulado de todos los motivos está en la tercera hoja.', last=last)
    rows = [r for r in suc['datos'] if r['alcance'] == 'app']
    lookup = {r['fecha']: r for r in rows}
    monthly = suc.get('acumulado_app') or {}
    missing_import = 'rechazos_importe_faltantes' if tipo == 'completo' else 'rechazos_importe_parcial_faltantes'
    issues = {key: sum(r.get(key, 0) for r in rows) for key in
              ('importes_faltantes', missing_import, 'comprobantes_revision', 'lineas_sin_comprobante')}
    if any(issues.values()):
        _texto(ws, 5, f"ATENCIÓN: {issues['comprobantes_revision']} comprobantes en revisión; "
               f"{issues['lineas_sin_comprobante']} líneas sin identificación; "
               f"{issues['importes_faltantes']} importes base faltantes; {issues[missing_import]} importes de rechazo faltantes.", last=last, fill='FFD6A0')
    elif not rows:
        _texto(ws, 5, 'Sin registros para esta sucursal y mes.', last=last, fill='FFD6A0')
    ws.cell(6, 1, 'Fecha')
    total = fin.day + 7
    for day in range(1, fin.day + 1):
        ws.cell(day + 6, 1, inicio.replace(day=day)).number_format = 'dd/mm/yyyy'
    ws.cell(total, 1, 'TOTALES')
    for index, (key, label, fmt) in enumerate(METRICAS):
        base_col = 2 + index * 3
        rechazo_col = base_col + 1
        ratio_col = base_col + 2
        ws.cell(6, base_col, label + ' base')
        ws.cell(6, rechazo_col, label + ' rechazo ' + tipo)
        ws.cell(6, ratio_col, '% rechazo ' + tipo)
        for day in range(1, fin.day + 1):
            row = day + 6
            values = lookup.get(inicio.replace(day=day), {})
            ws.cell(row, base_col, values.get(key) or 0).number_format = fmt
            ws.cell(row, rechazo_col, values.get(key + '_' + tipo) or 0).number_format = fmt
            _ratio(ws, row, ratio_col, get_column_letter(rechazo_col), get_column_letter(base_col))
        for col, field in ((base_col, key), (rechazo_col, key + '_' + tipo)):
            letter = get_column_letter(col)
            # Identidad documental no incluye fecha: el total mensual debe ser DISTINCT.
            value = monthly[field] if key == 'comprobantes' and field in monthly else f'=SUM({letter}7:{letter}{total-1})'
            ws.cell(total, col, value).number_format = fmt
        _ratio(ws, total, ratio_col, get_column_letter(rechazo_col), get_column_letter(base_col))
    _estilo_tabla(ws, 6, total, last)
    _configurar(ws, last)
    for row in range(1, 6):
        ws.row_dimensions[row].height = 30
    ws.column_dimensions['H'].width = 24
    ws.column_dimensions['I'].width = 24
    ws.print_title_rows = '1:6'
    ws.page_setup.fitToHeight = 1
    ws.auto_filter.ref = f'A6:{get_column_letter(last)}{total-1}'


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
