from datetime import date
from decimal import Decimal

import pytest
from flask import Flask, g
from app.services import litro_retornable_svc as svc
from app.routes.articulos import bp as articulos_bp
from app.routes.integracion_logistica import bp as integracion_bp


def fila(fecha='2026-12-01',suc='1',art=1,unidades='12',bultos='10',rechazo='2'):
    return dict(fecha=date.fromisoformat(fecha),sucursal=suc,sucursal_nombre='Sucursal '+suc,id_articulo=art,
        descripcion='Cerveza RET',unidades_por_bulto=Decimal(unidades),calibre_ml=1000,
        bultos=Decimal(bultos),rechazados=Decimal(rechazo),lineas=1)


def test_equivalencias_agrupaciones_y_conciliacion():
    r=svc.resumir([fila(),fila(art=2,unidades='6',bultos='3',rechazo='1'),
        fila(fecha='2026-12-02',bultos='0.5',rechazo='0'),fila(suc='2'),
        fila(fecha='2027-01-01',bultos='-1',rechazo='0')])
    assert len(r['diario'])==4
    assert len(r['mensual'])==3
    assert r['diario'][0]['cajones_facturados']==11.5
    assert r['diario'][0]['cajones_rechazados']==2.5
    assert r['diario'][0]['cajones_netos']==9
    assert r['mensual'][0]['dias_con_registro']==2
    assert r['mensual'][0]['promedio_diario_con_registro']==4.75
    for campo in ('cajones_facturados','cajones_rechazados','cajones_netos'):
        assert sum(d[campo] for d in r['diario'])==r['totales'][campo]
        assert sum(d[campo] for d in r['mensual'])==r['totales'][campo]
        assert sum(d[campo] for d in r['articulos'])==r['totales'][campo]
    assert r['diario'][-1]['cajones_netos']==-1


def test_sin_datos_no_inventa_fechas():
    r=svc.resumir([])
    assert r['diario']==r['mensual']==r['articulos']==[]
    assert r['totales']['cajones_netos']==0


@pytest.mark.parametrize('params',[
    {'desde':'2026-01-01'}, {'desde':'mal','hasta':'2026-01-01'},
    {'desde':'2026-02-01','hasta':'2026-01-01'}, {'desde':'2000-01-01','hasta':'2026-01-01'},
    {'calibre':'500'}, {'sucursal':''},{'empresa_id':''},
    {'desde':'20260101','hasta':'20260102'},
])
def test_valida_parametros(params):
    with pytest.raises(ValueError):svc.validar(**params)


@pytest.fixture
def app():
    a=Flask(__name__);a.config.update(TESTING=True,INTEGRATION_API_KEY='test-key')
    a.register_blueprint(articulos_bp);a.register_blueprint(integracion_bp)
    @a.before_request
    def user(): g.portal_user=a.config.get('TEST_USER')
    return a


def test_reporte_publico_sin_clave_reutiliza_mismo_reporte(app,monkeypatch):
    url='/api/v1/integracion/logistica/litro-retornable'
    calls=[]
    monkeypatch.setattr(svc,'get_reporte',lambda **kw:calls.append(kw) or {'diario':[]})
    c=app.test_client()
    for headers in ({},{'X-API-Key':'incorrecta'},{'Authorization':'Bearer test-key'}):
        r=c.get(url+'?desde=2026-01-01&hasta=2026-12-21&sucursal=2&calibre=1000',headers=headers)
        assert r.status_code==200
        assert r.headers['Cache-Control']=='no-store'
        assert calls[-1]['sucursal']=='2'
        assert calls[-1]['calibre']=='1000'


def test_panel_requiere_sesion_y_no_admite_api_key(app,monkeypatch):
    monkeypatch.setattr(svc,'get_reporte',lambda **kw:{'diario':[]})
    c=app.test_client();url='/api/articulos/litro-retornable'
    assert c.get(url,headers={'X-API-Key':'test-key'}).status_code==401
    app.config['TEST_USER']={'id':1}
    assert c.get(url).status_code==200


def test_errores_de_parametros_no_son_500(app):
    c=app.test_client()
    r=c.get('/api/v1/integracion/logistica/litro-retornable?calibre=500')
    assert r.status_code==400
    assert r.json['codigo']=='invalid_request'


def test_reporte_publico_funciona_sin_configurar_claves(app,monkeypatch):
    monkeypatch.setattr(svc,'get_reporte',lambda **kw:{'diario':[]})
    app.config['INTEGRATION_API_KEY']=None
    assert app.test_client().get('/api/v1/integracion/logistica/litro-retornable').status_code==200


def test_otros_endpoints_conservan_autenticacion_y_reporte_no_admite_escritura(app):
    c=app.test_client()
    assert c.get('/api/v1/integracion/logistica/pedidos').status_code==401
    for method in ('post','put','patch','delete'):
        assert getattr(c,method)('/api/v1/integracion/logistica/litro-retornable',headers={'X-API-Key':'test-key'}).status_code==405
