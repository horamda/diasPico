import unittest
from unittest.mock import patch
from decimal import Decimal
from flask import Flask
from app.services import dotacion_pallets_svc as svc
from app.routes.sync_sheets import bp


class PalletsTest(unittest.TestCase):
    @patch.object(svc, 'ensure_articulos_table')
    @patch.object(svc, 'ensure_ventas_detalle_table')
    @patch.object(svc, 'pg_cursor')
    def test_missing_conversion_is_not_a_zero_and_branch_is_parameterized(self, cursor, ventas, articulos):
        cur = cursor.return_value.__enter__.return_value
        cur.fetchall.return_value = [dict(fecha='2025-01-01', sucursal_id='2',
            venta=Decimal('12.25'), cuenta_orden=Decimal('3.5'),
            faltantes_venta=1, faltantes_cuenta_orden=0)]
        result = svc.get_pallets_diarios(2025, 1, '2')
        self.assertIsNone(result[0]['venta'])
        self.assertEqual(result[0]['cuenta_orden'], 3.5)
        sql, params = cur.execute.call_args.args
        self.assertEqual(params['sucursal'], '2')
        self.assertEqual(str(params['fin']), '2025-01-31')
        self.assertIn('rmcyo', sql)
        self.assertIn('GROUP BY v.fecha', sql)
        self.assertNotIn('operacion_camiones', sql)  # No multiplicar pallets por salida/chofer

    @patch('app.routes.sync_sheets.op_repo.get_detalle_mensual', return_value=[])
    @patch.object(svc, 'get_pallets_diarios', return_value=[{'fecha':'2025-01-03','sucursal_id':'2','venta':5,'cuenta_orden':2}])
    def test_pallets_are_opt_in_and_keep_days_without_staff(self, pallets, detalle):
        app = Flask(__name__)
        app.register_blueprint(bp)
        client = app.test_client()
        base = '/api/sync/operacion-camiones/mensual?anio=2025&mes=1&sucursal_id=2'
        self.assertEqual(client.get(base).get_json(), {'filas':[]})
        pallets.assert_not_called()
        result = client.get(base+'&incluir_pallets=1')
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.get_json()['pallets'][0]['venta'],5)
        pallets.assert_called_once_with(2025,1,'2')

    def test_invalid_month(self):
        with self.assertRaises(ValueError):
            svc.get_pallets_diarios(2025,13)

    @patch.object(svc, 'ensure_articulos_table')
    @patch.object(svc, 'ensure_ventas_detalle_table')
    @patch.object(svc, 'pg_cursor')
    def test_clients_grouped_by_day_and_deduplicated_across_branches(self, cursor, ventas, articulos):
        cur = cursor.return_value.__enter__.return_value
        cur.fetchall.return_value = [dict(fecha='2024-02-29', sucursal_id='TODAS', clientes_unicos=7)]
        result = svc.get_clientes_diarios(2024, 2)
        self.assertEqual(result[0]['clientes_unicos'], 7)
        sql, params = cur.execute.call_args.args
        self.assertIn("COUNT(DISTINCT NULLIF(TRIM(v.cliente), ''))", sql)
        self.assertIn('GROUP BY GROUPING SETS', sql)
        self.assertEqual(str(params['fin']), '2024-02-29')

    @patch('app.routes.sync_sheets.op_repo.get_detalle_mensual', return_value=[])
    @patch.object(svc, 'get_clientes_diarios', return_value=[{'fecha':'2025-01-03','sucursal_id':'2','clientes_unicos':4}])
    def test_clients_opt_in(self, clientes, detalle):
        app = Flask(__name__)
        app.register_blueprint(bp)
        client = app.test_client()
        base = '/api/sync/operacion-camiones/mensual?anio=2025&mes=1&sucursal_id=2'
        self.assertEqual(client.get(base).get_json(), {'filas': []})
        clientes.assert_not_called()
        result = client.get(base+'&incluir_clientes=1')
        self.assertEqual(result.get_json()['clientes'][0]['clientes_unicos'], 4)
        clientes.assert_called_once_with(2025, 1, '2')
