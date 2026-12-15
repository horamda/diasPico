from datetime import date
from io import BytesIO

import pytest
from flask import Flask
from openpyxl import load_workbook

from app.routes.rechazos import bp
from app.services import rechazos_export_svc as svc


def sample(sid='2', nombre='Dolores'):
    return {'id': sid, 'nombre': nombre, 'datos': [{
        'fecha': date(2026, 7, 1), 'alcance': 'app',
        'hl': 100, 'hl_completo': 4, 'hl_parcial': 2,
        'pedidos': 10, 'pedidos_completo': 3, 'pedidos_parcial': 2,
        'comprobantes': 12, 'comprobantes_completo': 4,
        'pedidos_ambos': 4,  # Un cliente aparece en ambos grupos.
        'importe': 1000, 'importe_completo': 40, 'importe_parcial': 20,
        'bultos': 200, 'bultos_completo': 8, 'bultos_parcial': 4,
    }]}


def saved(sucursales, mes='2026-07'):
    inicio, fin = svc._periodo(mes)
    stream = BytesIO()
    svc.build_workbook({'inicio': inicio, 'fin': fin, 'sucursales': sucursales}).save(stream)
    stream.seek(0)
    return load_workbook(stream)


def test_logistics_sheets_separate_types_and_ignore_all_motives_rows():
    branch = sample()
    branch['datos'].append(dict(branch['datos'][0], alcance='todos', hl_completo=900, hl_parcial=800))
    branch['acumulado_app'] = {'comprobantes': 11, 'comprobantes_completo': 3, 'comprobantes_parcial': 2}
    wb = saved([branch])
    main, partial = wb.worksheets[:2]
    assert main['C7'].value == 4
    assert partial['C7'].value == 2
    assert main['F7'].value == 3 and partial['F7'].value == 2
    assert main['I7'].value == 40 and partial['I7'].value == 20
    assert main['L7'].value == 8 and partial['L7'].value == 4
    assert main['O7'].value == 4
    assert main['N38'].value == 11 and main['O38'].value == 3
    assert partial['O38'].value == 2
    assert main['G38'].value == '=IF(E38=0,"",F38/E38)'
    assert main['F38'].value == '=SUM(F7:F37)'
    assert main['A37'].value.date() == date(2026, 7, 31)
    assert main['B8'].value == 0
    assert main.freeze_panes == 'B7'
    assert main.auto_filter.ref == 'A6:P37'


def test_partial_changes_only_affect_partial_logistics_sheet():
    branch = sample()
    original = saved([branch])
    for key in ('hl_parcial', 'pedidos_parcial', 'importe_parcial', 'bultos_parcial'):
        branch['datos'][0][key] = 999999
    changed = saved([branch])
    assert list(original.worksheets[0].values) == list(changed.worksheets[0].values)
    assert changed.worksheets[1]['C7'].value == 999999
    branch['datos'][0]['rechazos_importe_parcial_faltantes'] = 1
    assert 'ATENCIÓN' in saved([branch]).worksheets[1]['A5'].value


def test_all_branches_are_separate_and_names_are_safe():
    first = sample('1', '=Casa/central[]')
    first['datos'][0]['hl_completo'] = 17
    wb = saved([first, sample()])
    assert wb.sheetnames == ['Completos logísticos 1', 'Parciales logísticos 1', 'Acumulado todos 1', 'Completos logísticos 2', 'Parciales logísticos 2', 'Acumulado todos 2']
    assert wb.worksheets[0]['C7'].value == 17
    assert wb.worksheets[3]['C7'].value == 4
    assert wb.worksheets[0]['A1'].data_type == 's'


def test_empty_leap_month_and_missing_data_warning():
    wb = saved([{'id': '2', 'nombre': 'Dolores', 'datos': []}], '2028-02')
    assert 'Sin registros' in wb.worksheets[0]['A5'].value
    assert wb.worksheets[0]['A35'].value.date() == date(2028, 2, 29)
    assert wb.worksheets[0]['A36'].value == 'TOTALES'
    branch = sample()
    branch['datos'][0]['rechazos_importe_faltantes'] = 1
    assert 'ATENCIÓN' in saved([branch]).worksheets[0]['A5'].value


@pytest.mark.parametrize('mes', ['', '2026-7', '2026-13', '0000-01', '2026-07-01'])
def test_invalid_month_rejected_before_database(mes):
    with pytest.raises(ValueError):
        svc.get_datos(mes, '2')


def test_export_route_returns_excel_and_validation_errors(monkeypatch):
    app = Flask(__name__)
    app.register_blueprint(bp)
    monkeypatch.setattr(svc, 'get_datos', lambda mes, sucursal: {
        'inicio': date(2026, 7, 1), 'fin': date(2026, 7, 31), 'sucursales': [sample()]})
    response = app.test_client().get('/api/rechazos/mensual/export?mes=2026-07&sucursal=2')
    assert response.status_code == 200
    assert response.headers['Content-Disposition'].endswith('rechazos_2026-07_2.xlsx')
    assert load_workbook(BytesIO(response.data)).sheetnames == ['Completos logísticos', 'Parciales logísticos', 'Acumulado todos']
    def invalid(*args):
        raise ValueError('Sucursal desconocida')
    monkeypatch.setattr(svc, 'get_datos', invalid)
    response = app.test_client().get('/api/rechazos/mensual/export?mes=2026-07&sucursal=xxx')
    assert response.status_code == 400


def test_unknown_branch_rejected(monkeypatch):
    monkeypatch.setattr(svc.sucursales_svc, 'listar', lambda: [{'id': '2', 'nombre': 'Dolores'}])
    with pytest.raises(ValueError, match='Sucursal desconocida'):
        svc.get_datos('2026-07', 'unknown')


def test_accumulated_sheet_deduplicates_customers_and_keeps_review_separate():
    branch = sample()
    branch['acumulado_todos'] = {
        'hl': 100, 'hl_completo': 4, 'hl_parcial': 2, 'hl_acumulado': 6,
        'pedidos': 10, 'pedidos_completo': 3, 'pedidos_parcial': 2, 'pedidos_acumulado': 4,
        'comprobantes': 12, 'comprobantes_completo': 4, 'comprobantes_parcial': 2,
        'comprobantes_acumulado': 6, 'comprobantes_revision': 1,
    }
    ws = saved([branch])['Acumulado todos']
    assert ws['C8'].value == 3 and ws['D8'].value == 2
    assert ws['E8'].value == 4  # No sumar clientes presentes en ambos grupos.
    assert ws['E11'].value == 6 and ws['G11'].value == 1
    assert ws['F8'].value == '=IF(B8=0,"",E8/B8)'
    assert 'ATENCIÓN' in ws['A5'].value
    assert 'deshabilitados' in ws['A2'].value
