"""Audita un CSV del ERP y sincroniza solamente coordenadas de clientes existentes.

Sin --apply genera reportes; con --apply respalda antes de escribir en una única
transacción serializable. No reemplaza coordenadas con pares inválidos ni toca
las correcciones manuales de rt_cliente_entrega.
"""
import argparse
import csv
import io
import json
import math
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import median

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.utils.coordenadas import coordenadas_precisas


def par(x, y):
    try:
        lon, lat = float(str(x).strip().replace(',', '.')), float(str(y).strip().replace(',', '.'))
    except (TypeError, ValueError):
        return None, 'no_numerico'
    if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
        return None, 'fuera_rango'
    if lat == 0 or lon == 0:
        return None, 'cero'
    if not (-41.5 < lat < -33 and -63.5 < lon < -56):
        return None, 'fuera_area_rutas'
    return (lat, lon), 'utilizable'


def leer_csv(path):
    raw = Path(path).read_bytes()
    try:
        contenido = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        contenido = raw.decode('cp1252')
    reader = csv.DictReader(io.StringIO(contenido), delimiter=';')
    requeridas = {'Cliente', 'Sucursal', 'Coord X', 'Coord Y', 'Coord X de entrega', 'Coord Y de entrega'}
    if not requeridas.issubset(reader.fieldnames or []) or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValueError('Encabezados faltantes o duplicados')
    rows = list(reader)
    ids = [r['Cliente'].strip() for r in rows]
    if not rows or len(set(ids)) != len(ids) or not all(ids):
        raise ValueError('Archivo vacío o códigos vacíos/duplicados')
    if any(None in r or any(v is None for v in r.values()) for r in rows):
        raise ValueError('Filas incompletas o con columnas adicionales')
    return rows


def km(a, b):
    return math.hypot((a[0]-b[0])*111, (a[1]-b[1])*111*math.cos(math.radians((a[0]+b[0])/2)))


def planificar(rows, clientes, rutas, geografia, manuales):
    cambios, detalle = [], []
    resumen = Counter(filas_archivo=len(rows), clientes_db=len(clientes), rutas_db=len(rutas), correcciones_manuales=len(manuales))
    puntos = defaultdict(list)
    ids_archivo = {r['Cliente'].strip() for r in rows}
    for r in rows:
        cid = r['Cliente'].strip()
        base, eb = par(r['Coord X'], r['Coord Y'])
        entrega, ee = par(r['Coord X de entrega'], r['Coord Y de entrega'])
        destino = coordenadas_precisas(dict(coord_x=r['Coord X'], coord_y=r['Coord Y'],
            coord_x_entrega=r['Coord X de entrega'], coord_y_entrega=r['Coord Y de entrega']), area_rutas=True)
        resumen['con_coordenadas_utilizables' if destino else 'sin_coordenadas_utilizables'] += 1
        fila = dict(cliente=cid, localidad=r.get('Descripcion localidad', ''), estado_base=eb, estado_entrega=ee,
                    latitud=destino[0] if destino else '', longitud=destino[1] if destino else '',
                    accion='', distancia_cambio_km='', lejos_centro_localidad_km='', ubicacion_compartida=0)
        detalle.append(fila)
        if destino:
            puntos[fila['localidad']].append(destino)
        old = clientes.get(cid)
        if old is None:
            fila['accion'] = 'no_existe_en_db'; resumen[fila['accion']] += 1; continue
        if str(old['sucursal'] or '').strip() != r['Sucursal'].strip():
            fila['accion'] = 'sucursal_distinta_revisar'; resumen[fila['accion']] += 1; continue
        if not destino:
            fila['accion'] = 'conservar_sin_datos_utilizables'; continue
        # Se validan pares completos: nunca mezclar X de un origen con Y de otro.
        nuevos = {k: old[k] for k in ('coord_x', 'coord_y', 'coord_x_entrega', 'coord_y_entrega')}
        for p, x, y in ((base, 'coord_x', 'coord_y'), (entrega, 'coord_x_entrega', 'coord_y_entrega')):
            if p and par(old[x], old[y])[0] != p:
                nuevos[x], nuevos[y] = str(p[1]), str(p[0])
        if any(nuevos[k] != old[k] for k in nuevos):
            cambios.append(dict(tabla='clientes', id=cid, antes={k:old[k] for k in nuevos}, despues=nuevos))
        target_rt = target_geo = coordenadas_precisas(nuevos, area_rutas=True)
        rt = rutas.get(cid)
        if rt and (rt['lat'], rt['lng']) != target_rt:
            cambios.append(dict(tabla='rt_cliente', id=cid, antes={'lat':rt['lat'], 'lng':rt['lng']},
                                despues={'lat':target_rt[0], 'lng':target_rt[1]}))
            anterior = par(rt['lng'], rt['lat'])[0]
            if anterior:
                fila['distancia_cambio_km'] = round(km(anterior, target_rt), 3)
        geo = geografia.get(cid)
        if geo is None or (float(geo['latitud']) if geo['latitud'] is not None else None,
                           float(geo['longitud']) if geo['longitud'] is not None else None) != target_geo:
            cambios.append(dict(tabla='cliente_geografia', id=cid, antes=geo,
                                despues=dict(latitud=target_geo[0], longitud=target_geo[1], localidad=old['localidad'], sucursal=old['sucursal'])))
        fila['accion'] = 'sincronizar' if any(c['id'] == cid for c in cambios) else 'sin_cambios'
        if cid in manuales:
            fila['accion'] += ';correccion_manual_conservada'
    centros = {loc:(median(p[0] for p in ps),median(p[1] for p in ps)) for loc,ps in puntos.items() if len(ps)>=3}
    frecuencias = Counter((f['latitud'],f['longitud']) for f in detalle if f['latitud'] != '')
    for f in detalle:
        if f['latitud'] == '': continue
        p = f['latitud'], f['longitud']
        f['ubicacion_compartida'] = frecuencias[p]
        if f['localidad'] in centros:
            distancia = km(p, centros[f['localidad']])
            if distancia > 15:
                f['lejos_centro_localidad_km'] = round(distancia,3)
                resumen['a_mas_de_15_km_mediana_localidad'] += 1
    for cid in clientes.keys() - ids_archivo:
        detalle.append(dict(cliente=cid,localidad=clientes[cid]['localidad'],accion='ausente_del_archivo_conservado'))
    resumen['ausentes_del_archivo_conservados'] = len(clientes.keys() - ids_archivo)
    resumen['cambios_por_tabla'] = dict(Counter(c['tabla'] for c in cambios))
    resumen['clientes_con_cambios'] = len({c['id'] for c in cambios})
    return cambios, detalle, dict(resumen)


def main():
    import psycopg2
    from psycopg2.extras import RealDictCursor, execute_values
    from dotenv import load_dotenv
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archivo', type=Path)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--salida', type=Path, default=Path('exports/coordenadas'))
    args = parser.parse_args()
    rows = leer_csv(args.archivo)
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
    url = os.getenv('RAILWAY_URL') or os.getenv('DATABASE_URL') or os.getenv('POSTGRES_URL') or os.getenv('DATABASE_PUBLIC_URL')
    if not url:
        raise RuntimeError('No hay conexión configurada')
    conn = psycopg2.connect(url, connect_timeout=10)
    conn.set_session(isolation_level='SERIALIZABLE', readonly=not args.apply)
    out = args.salida / datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    out.mkdir(parents=True)
    try:
        with conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SET LOCAL statement_timeout = '30s'")
            cur.execute("SET LOCAL lock_timeout = '5s'")
            cur.execute('SELECT cliente,sucursal,localidad,coord_x,coord_y,coord_x_entrega,coord_y_entrega FROM clientes')
            clientes = {r['cliente']:dict(r) for r in cur.fetchall()}
            cur.execute('SELECT id_cliente,lat,lng FROM rt_cliente')
            rutas = {str(r['id_cliente']):dict(r) for r in cur.fetchall()}
            cur.execute('SELECT cliente_id,latitud,longitud,localidad,sucursal,updated_at FROM cliente_geografia')
            geo = {r['cliente_id']:dict(r) for r in cur.fetchall()}
            cur.execute('SELECT id_cliente,lat,lng FROM rt_cliente_entrega WHERE lat IS NOT NULL OR lng IS NOT NULL')
            manuales = {str(r['id_cliente']):dict(r) for r in cur.fetchall()}
            cambios, detalle, resumen = planificar(rows, clientes, rutas, geo, manuales)
            (out/'respaldo_y_cambios.json').write_text(json.dumps(cambios,ensure_ascii=False,indent=2,default=str),encoding='utf-8')
            with (out/'analisis_coordenadas.csv').open('w',encoding='utf-8-sig',newline='') as f:
                w = csv.DictWriter(f,fieldnames=list(detalle[0]),delimiter=';')
                w.writeheader(); w.writerows(detalle)
            if args.apply:
                consultas = {
                    'clientes': ('''UPDATE clientes c SET coord_x=v.x,coord_y=v.y,coord_x_entrega=v.ex,coord_y_entrega=v.ey
                        FROM (VALUES %s) AS v(id,x,y,ex,ey) WHERE c.cliente=v.id RETURNING c.cliente''',
                        lambda c: (c['id'], *(c['despues'][k] for k in ('coord_x','coord_y','coord_x_entrega','coord_y_entrega')))),
                    'rt_cliente': ('''UPDATE rt_cliente c SET lat=v.lat,lng=v.lng
                        FROM (VALUES %s) AS v(id,lat,lng) WHERE c.id_cliente=v.id RETURNING c.id_cliente''',
                        lambda c: (int(c['id']),c['despues']['lat'],c['despues']['lng'])),
                    'cliente_geografia': ('''INSERT INTO cliente_geografia (cliente_id,latitud,longitud,localidad,sucursal)
                        VALUES %s ON CONFLICT (cliente_id) DO UPDATE SET latitud=EXCLUDED.latitud,
                        longitud=EXCLUDED.longitud,updated_at=NOW() RETURNING cliente_id''',
                        lambda c: (c['id'], *(c['despues'][k] for k in ('latitud','longitud','localidad','sucursal')))),
                }
                for tabla, (query, valores) in consultas.items():
                    lote = [valores(c) for c in cambios if c['tabla'] == tabla]
                    if lote and len(execute_values(cur, query, lote, page_size=500, fetch=True)) != len(lote):
                        raise RuntimeError('La cantidad actualizada no coincide con el plan')
        resumen['aplicado'] = args.apply
        (out/'resumen.json').write_text(json.dumps(resumen,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps({'reporte':str(out.resolve()),**resumen},ensure_ascii=False))
    finally:
        conn.close()


if __name__ == '__main__':
    main()
