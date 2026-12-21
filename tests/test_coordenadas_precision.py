from app.utils.coordenadas import coordenadas_precisas
from app.rutas.maestro import coordenadas
from app.services.upload_svc import _coord_pair


def test_latitud_entrega_redondeada_elige_par_comercial_completo():
    row = dict(coord_x='-56.67591', coord_y='-36.722189', coord_x_entrega='-56.675911', coord_y_entrega='-36.72')
    for select in (coordenadas_precisas, coordenadas, _coord_pair):
        assert select(row) == (-36.722189, -56.67591)


def test_entrega_mas_precisa_y_empate():
    row = dict(coord_x='-56.67', coord_y='-36.72', coord_x_entrega='-56.675911', coord_y_entrega='-36.722189')
    assert coordenadas_precisas(row) == (-36.722189, -56.675911)
    row.update(coord_x='-56.676111', coord_y='-36.723111')
    assert coordenadas_precisas(row) == (-36.722189, -56.675911)


def test_ceros_relleno_coma_decimal_y_exponente():
    row = dict(coord_x='-56,67591', coord_y='-36,722189', coord_x_entrega='-56.675911', coord_y_entrega='-36.720000')
    assert coordenadas_precisas(row) == (-36.722189, -56.67591)
    row['coord_y'] = '-3.6722189E1'
    assert coordenadas_precisas(row) == (-36.722189, -56.67591)


def test_pares_invalidos_no_se_mezclan():
    row = dict(coord_x='-56.675911', coord_y='', coord_x_entrega='', coord_y_entrega='-36.722189')
    assert coordenadas_precisas(row) is None
    assert _coord_pair(row) is None
    assert coordenadas(row) == (None, None)
    row.update(coord_x_entrega='NaN',coord_y='-36.722189')
    assert coordenadas_precisas(row) == (-36.722189, -56.675911)


def test_area_rutas_y_pares_cero():
    assert coordenadas_precisas(dict(coord_x='0',coord_y='-36.72')) is None
    row = dict(coord_x='-65.123456',coord_y='-26.123456',coord_x_entrega='-56.7',coord_y_entrega='-36.7')
    assert coordenadas(row) == (-36.7,-56.7)
