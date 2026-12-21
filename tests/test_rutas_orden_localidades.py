from app.rutas.localidades import ORDEN_LOCALIDADES, clave_localidad


def test_orden_logistico_completo_y_localidades_adicionales():
    assert sorted(reversed(ORDEN_LOCALIDADES), key=clave_localidad) == list(ORDEN_LOCALIDADES)
    assert sorted(['DOLORES', 'nueva atlantis', 'MAR DE AJÓ', 'GENERAL   LAVALLE'], key=clave_localidad) == [
        'GENERAL   LAVALLE', 'MAR DE AJÓ', 'nueva atlantis', 'DOLORES']
