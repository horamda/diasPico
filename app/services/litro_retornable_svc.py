"""Cajones equivalentes de cerveza litro retornable por fecha y sucursal."""
from datetime import date, datetime, timezone
from decimal import Decimal

from app.database import pg_cursor

MAX_DIAS = 3660
CALIBRES = {'litro': (970, 985, 1000), '1000': (1000,)}
CRITERIOS = {
    'producto': 'Cerveza, tipo MERCADERIA, descripción RET o terminada en 1000RE y calibre calculado del maestro.',
    'cajon': '12 botellas. Cajones = bultos × unidades_por_bulto / 12; se conservan fracciones.',
    'documentos': 'FCVTA y PRVTA. Excluye remitos, comodatos, RMCYO y otros documentos. Incluye líneas sin cargo dentro de facturas/preventas.',
    'netos': 'Facturados menos bultos_rechazados registrados; no acredita entrega real ni contempla devoluciones en otra fuente.',
    'fecha': 'Fecha del movimiento de ventas_detalle; no es fecha de entrega confirmada.',
    'ausencia': 'Sin fila significa sin registros, no necesariamente venta cero. Los meses pueden estar incompletos.',
    'promedio': 'Cajones netos / días con registros de estos artículos en la sucursal y mes.',
}


def validar(desde=None, hasta=None, sucursal='TODAS', empresa_id='1', calibre='litro'):
    if calibre not in CALIBRES:
        raise ValueError('calibre debe ser litro (970, 985 y 1000 ml) o 1000.')
    if not sucursal or len(sucursal) > 50 or not empresa_id or len(empresa_id) > 50:
        raise ValueError('Sucursal y empresa_id son obligatorios y admiten hasta 50 caracteres.')
    if bool(desde) != bool(hasta):
        raise ValueError('Indicá desde y hasta juntos, en formato YYYY-MM-DD.')
    if desde:
        try:
            inicio, fin = date.fromisoformat(desde), date.fromisoformat(hasta)
            if inicio.isoformat() != desde or fin.isoformat() != hasta:
                raise ValueError('Formato de fecha no ISO')
        except (ValueError, TypeError):
            raise ValueError('Fechas inválidas; usá YYYY-MM-DD.') from None
        if inicio > fin or (fin-inicio).days >= MAX_DIAS:
            raise ValueError(f'El período debe estar ordenado y no superar {MAX_DIAS} días.')
        return inicio, fin
    return None, None


def _numero(n):
    return float(round(n, 4))


def resumir(rows):
    diario, mensual, articulos = {}, {}, {}
    cero = lambda: {'facturados': Decimal(0), 'rechazados': Decimal(0), 'lineas': 0}
    total = cero()
    for row in rows:
        dia = row['fecha'].isoformat()
        suc = row['sucursal']
        nombre = row['sucursal_nombre'] or suc
        factor = Decimal(str(row['unidades_por_bulto'])) / 12
        bruto = Decimal(str(row['bultos'] or 0))*factor
        rechazo = Decimal(str(row['rechazados'] or 0))*factor
        d = diario.setdefault((dia,suc), dict(fecha=dia,sucursal=suc,sucursal_nombre=nombre,**cero()))
        m = mensual.setdefault((dia[:7],suc), dict(mes=dia[:7],sucursal=suc,sucursal_nombre=nombre,dias=set(),**cero()))
        a = articulos.setdefault(row['id_articulo'],dict(id_articulo=row['id_articulo'],descripcion=row['descripcion'].strip(),
            calibre_ml=int(row['calibre_ml']),unidades_por_bulto=float(row['unidades_por_bulto']),**cero()))
        m['dias'].add(dia)
        for item in (d,m,a,total):
            item['facturados'] += bruto
            item['rechazados'] += rechazo
            item['lineas'] += row['lineas']
    def salida(item):
        out = {k:v for k,v in item.items() if k not in {'facturados','rechazados','dias'}}
        netos = item['facturados']-item['rechazados']
        out.update(cajones_facturados=_numero(item['facturados']), cajones_rechazados=_numero(item['rechazados']), cajones_netos=_numero(netos))
        if 'dias' in item:
            out.update(dias_con_registro=len(item['dias']), promedio_diario_con_registro=_numero(netos/len(item['dias'])))
        return out
    return dict(totales=salida(total), diario=[salida(diario[k]) for k in sorted(diario)],
                mensual=[salida(mensual[k]) for k in sorted(mensual)],
                articulos=[salida(articulos[k]) for k in sorted(articulos)])


def get_reporte(desde=None, hasta=None, sucursal='TODAS', empresa_id='1', calibre='litro'):
    inicio, fin = validar(desde,hasta,sucursal,empresa_id,calibre)
    params={'empresa':empresa_id, 'suc':sucursal, 'calibres':list(CALIBRES[calibre])}
    base = """COALESCE(NULLIF(TRIM(v.empresa),''),'1')=%(empresa)s
        AND (%(suc)s='TODAS' OR COALESCE(NULLIF(TRIM(v.sucursal),''),'1')=%(suc)s)"""
    with pg_cursor() as cur:
        cur.execute("SET LOCAL statement_timeout = '60s'")
        cur.execute(f'''SELECT COALESCE(NULLIF(TRIM(v.sucursal),''),'1') sucursal,
            MIN(v.fecha) desde, MAX(v.fecha) hasta FROM ventas_detalle v
            WHERE {base} GROUP BY 1 ORDER BY 1''',params)
        cobertura = [dict(r) for r in cur.fetchall()]
        cur.execute('SELECT id,nombre FROM sucursales ORDER BY id')
        sucursales = [dict(id=str(r['id']),nombre=r['nombre']) for r in cur.fetchall()]
        nombres = {s['id']:s['nombre'] for s in sucursales}
        if inicio is None:
            inicios=[c['desde'] for c in cobertura if c['desde']]
            fines=[c['hasta'] for c in cobertura if c['hasta']]
            inicio,fin=(min(inicios),max(fines)) if inicios else (None,None)
        rows=[]
        if inicio and fin:
            validar(inicio.isoformat(),fin.isoformat(),sucursal,empresa_id,calibre)
            params.update(desde=inicio,hasta=fin)
            cur.execute(f'''SELECT v.fecha, COALESCE(NULLIF(TRIM(v.sucursal),''),'1') sucursal,
                a.id_articulo,a.descripcion,a.unidades_por_bulto,
                ROUND(a.valor_unidad_medida*100000/NULLIF(a.unidades_por_bulto,0)) calibre_ml,
                SUM(COALESCE(v.bultos,0)) bultos, SUM(COALESCE(v.bultos_rechazados,0)) rechazados,
                COUNT(*) lineas
                FROM ventas_detalle v JOIN articulos a ON a.id_articulo=v.id_articulo
                WHERE {base} AND v.fecha BETWEEN %(desde)s AND %(hasta)s
                AND UPPER(TRIM(COALESCE(v.documento,''))) IN ('FCVTA','PRVTA')
                AND LOWER(TRIM(COALESCE(v.detalle_documento,''))) NOT LIKE '%%remit%%'
                AND LOWER(TRIM(COALESCE(v.detalle_documento,''))) NOT LIKE '%%comod%%'
                AND UPPER(TRIM(COALESCE(a.tipo_producto,'')))='MERCADERIA'
                AND UPPER(TRIM(COALESCE(a.division,'')))='CERVEZAS'
                AND (a.descripcion ~* 'RET' OR TRIM(a.descripcion) ~* '1000RE$')
                AND a.unidades_por_bulto > 0
                AND ROUND(a.valor_unidad_medida*100000/NULLIF(a.unidades_por_bulto,0))=ANY(%(calibres)s)
                GROUP BY v.fecha,2,a.id_articulo,a.descripcion,a.unidades_por_bulto,a.valor_unidad_medida
                ORDER BY v.fecha,2,a.id_articulo''',params)
            rows=[dict(r,sucursal_nombre=nombres.get(r['sucursal'],r['sucursal'])) for r in cur.fetchall()]
    for c in cobertura:
        c.update(sucursal_nombre=nombres.get(c['sucursal'],c['sucursal']))
        c['desde']=c['desde'].isoformat() if c['desde'] else None
        c['hasta']=c['hasta'].isoformat() if c['hasta'] else None
    return dict(api_version='v1',generado_en=datetime.now(timezone.utc).isoformat(),
        filtros=dict(desde=inicio.isoformat() if inicio else None,hasta=fin.isoformat() if fin else None,
                     sucursal=sucursal,empresa_id=empresa_id,calibre=calibre,calibres_ml=CALIBRES[calibre],botellas_por_cajon=12),
        criterios=CRITERIOS,cobertura=cobertura,sucursales=sucursales,**resumir(rows))
