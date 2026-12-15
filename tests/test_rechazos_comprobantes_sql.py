"""Prueba SQL real de sólo lectura: CTEs aisladas, sin tablas ni datos persistidos."""
import os
from contextlib import contextmanager
from datetime import date

import pytest
import psycopg2
from psycopg2.extras import RealDictCursor

from app.services import rechazos_svc as rec


@pytest.fixture
def database(monkeypatch):
    dsn = os.getenv('RECHAZOS_TEST_DSN')
    if not dsn:
        pytest.skip('RECHAZOS_TEST_DSN habilita la prueba PostgreSQL de sólo lectura')
    conn = psycopg2.connect(dsn, connect_timeout=10)
    conn.set_session(readonly=True, autocommit=True)
    # Mismo número en dos sucursales; dos documentos distintos para un cliente;
    # documento mixto con una línea fuera de los filtros de mercadería/motivo;
    # dos líneas completas no deben duplicar el documento.
    cte = """WITH ventas_detalle AS (
      SELECT id, sucursal, '1'::text empresa, documento, ''::text letra,
        '1'::text serie, numero, DATE '2026-11-01' fecha, cliente,
        ''::text detalle_documento, id_articulo, motivo_rechazo, rechazo_total,
        cantidad::numeric bultos, cantidad::numeric bultos_rechazados,
        cantidad::numeric unidad_medida, cantidad::numeric unidad_medida_rechazado,
        0::numeric unidad_paquete_rechazado, cantidad::numeric importe_neto,
        cantidad::numeric importe_neto_rechazado
      FROM (VALUES
        (1,'1','FCVTA','100','A',1,'OK','SI',10),
        (2,'1','FCVTA','100','A',1,'OK','SI',5),
        (3,'2','FCVTA','100','A',1,'OK','NO',7),
        (4,'1','FCVTA','101','A',1,'OK','NO',3),
        (5,'1','FCVTA','102','B',1,'OK','SI',4),
        (6,'1','FCVTA','102','B',2,'OFF','NO',6),
        (7,'1','COMOD','103','C',1,'OK','SI',100),
        (8,'1','FCVTA','104','D',1,'OFF','SI',20),
        (9,'1','FCVTA','','E',1,'OK','SI',2)
      ) x(id,sucursal,documento,numero,cliente,id_articulo,motivo_rechazo,rechazo_total,cantidad)
    ), articulos AS (
      SELECT 1 id_articulo, 'MERCADERIA'::text tipo_producto
      UNION ALL SELECT 2, 'ENVASE'
    ), rechazos AS (
      SELECT 'ok'::text motivo_key, TRUE tomar, 'Logistica'::text sector
      UNION ALL SELECT 'off',FALSE,'Administracion'
    ) """
    @contextmanager
    def cursor():
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            class Wrapped:
                def execute(self, sql, params):
                    cur.execute(cte + sql, params)
                def fetchone(self):
                    return cur.fetchone()
            yield Wrapped()
    monkeypatch.setattr(rec, 'pg_cursor', cursor)
    for name in ('ensure_table', 'ensure_ventas_detalle_table', 'ensure_articulos_table'):
        monkeypatch.setattr(rec, name, lambda: None)
    yield
    conn.close()


def test_comprobantes_exclusivos_y_sucursal_aislada(database):
    d = rec.get_desglose(date(2026,11,1), date(2026,11,30), 'TODAS')['rechazos_desglose']
    assert d['base']['comprobantes'] == 5  # sin COMOD, incluye base de motivo OFF
    assert d['completos']['comprobantes'] == 1
    assert d['parciales']['comprobantes'] == 2
    assert d['inconsistentes']['comprobantes'] == 1
    assert d['combinados']['comprobantes'] == 4
    assert d['completos']['bultos'] == 15
    assert d['parciales']['bultos'] == 10
    assert d['inconsistentes']['bultos'] == 6
    assert d['lineas_sin_comprobante'] == 1
    assert d['clientes_en_ambos'] == 1  # A tiene dos documentos en sucursal 1
    central = rec.get_desglose(date(2026,11,1),date(2026,11,30),'1')['rechazos_desglose']
    dolores = rec.get_desglose(date(2026,11,1),date(2026,11,30),'2')['rechazos_desglose']
    assert central['completos']['comprobantes'] == 1
    assert dolores['completos']['comprobantes'] == 0
    assert dolores['parciales']['comprobantes'] == 1
    assert central['combinados']['comprobantes'] + dolores['combinados']['comprobantes'] == d['combinados']['comprobantes']
