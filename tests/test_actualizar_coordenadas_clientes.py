import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('coords', Path(__file__).parents[1]/'scripts/actualizar_coordenadas_clientes.py')
coords = importlib.util.module_from_spec(spec)
spec.loader.exec_module(coords)


class CoordenadasTest(unittest.TestCase):
    def test_pares_invalidos_y_decimales(self):
        self.assertEqual(coords.par('-56,7','-36,7')[0],(-36.7,-56.7))
        for x,y in [('0','0'),('nan','-36'),('-36','-56'),('181','-36'),('-56',''),('-65','-26')]:
            self.assertIsNone(coords.par(x,y)[0])

    def test_sincroniza_preferencias_sin_tocar_maestro_ni_manuales(self):
        r={'Cliente':'1','Sucursal':'1','Coord X':'-56.7','Coord Y':'-36.7','Coord X de entrega':'-56.8','Coord Y de entrega':'-36.8'}
        old={'sucursal':'1','localidad':'Costa','coord_x':'-56.7','coord_y':'-36.7','coord_x_entrega':'-56.8','coord_y_entrega':'-36.8'}
        cambios,_,res = coords.planificar([r],{'1':old},{'1':{'lat':None,'lng':None}}, {}, {'1':{'lat':-36.9,'lng':-56.9}})
        self.assertEqual([c['tabla'] for c in cambios],['rt_cliente','cliente_geografia'])
        self.assertEqual(cambios[0]['despues'],{'lat':-36.8,'lng':-56.8})
        self.assertEqual(cambios[1]['despues']['latitud'],-36.8)
        self.assertEqual(res['correcciones_manuales'],1)
        rutas={'1':{'lat':-36.8,'lng':-56.8}}
        geo={'1':{'latitud':-36.8,'longitud':-56.8}}
        self.assertEqual(coords.planificar([r],{'1':old},rutas,geo,{})[0],[])
        r['Coord X']='0';r['Coord Y']='0';r['Coord X de entrega']='0';r['Coord Y de entrega']='0'
        self.assertEqual(coords.planificar([r],{'1':old},rutas,geo,{})[0],[])

    def test_rechaza_duplicados(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'clientes.csv'
            path.write_text('Cliente;Sucursal;Coord X;Coord Y;Coord X de entrega;Coord Y de entrega\n1;1;0;0;0;0\n1;1;0;0;0;0\n',encoding='utf-8')
            with self.assertRaises(ValueError): coords.leer_csv(path)


if __name__ == '__main__':
    unittest.main()
