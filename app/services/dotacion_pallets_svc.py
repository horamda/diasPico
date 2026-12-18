"""Pallets documentados por fecha y sucursal, con los criterios de Días Pico."""
from calendar import monthrange
from datetime import date

from app.database import pg_cursor
from app.services.pico_svc import IS_MERCADERIA, V_IS_RMCYO, V_NOT_REMITO, V_PALLETS_EXPR, V_CLIENT_KEY
from app.services.articulos_svc import ensure_articulos_table
from app.services.ventas_svc import ensure_ventas_detalle_table


def get_pallets_diarios(anio: int, mes: int, sucursal: str = 'TODAS') -> list[dict]:
    inicio = date(anio, mes, 1)
    fin = date(anio, mes, monthrange(anio, mes)[1])
    ensure_ventas_detalle_table()
    ensure_articulos_table()
    suc_expr = "COALESCE(NULLIF(TRIM(v.sucursal), ''), '1')"
    filtro = f'AND {suc_expr} = %(sucursal)s' if sucursal != 'TODAS' else ''
    with pg_cursor() as cur:
        cur.execute(f"""
            SELECT v.fecha::text AS fecha, {suc_expr} AS sucursal_id,
                SUM(CASE WHEN NOT {V_IS_RMCYO} THEN {V_PALLETS_EXPR} ELSE 0 END) AS venta,
                SUM(CASE WHEN {V_IS_RMCYO} THEN {V_PALLETS_EXPR} ELSE 0 END) AS cuenta_orden,
                COUNT(*) FILTER (WHERE NOT {V_IS_RMCYO} AND COALESCE(v.bultos, 0) <> 0
                    AND COALESCE(a.bultos_por_pallet, 0) <= 0) AS faltantes_venta,
                COUNT(*) FILTER (WHERE {V_IS_RMCYO} AND COALESCE(v.bultos, 0) <> 0
                    AND COALESCE(a.bultos_por_pallet, 0) <= 0) AS faltantes_cuenta_orden
            FROM ventas_detalle v
            LEFT JOIN articulos a ON v.id_articulo = a.id_articulo
            WHERE v.fecha BETWEEN %(inicio)s AND %(fin)s {filtro}
              AND ({IS_MERCADERIA} OR a.id_articulo IS NULL)
              AND ({V_IS_RMCYO} OR ({V_NOT_REMITO}))
            GROUP BY v.fecha, {suc_expr}
            ORDER BY v.fecha, {suc_expr}
        """, {'inicio': inicio, 'fin': fin, 'sucursal': sucursal})
        result = []
        for row in cur.fetchall():
            item = dict(row)
            for field in ('venta', 'cuenta_orden'):
                # No presentar una suma parcial como total válido.
                item[field] = None if item[f'faltantes_{field}'] else float(item[field] or 0)
            result.append(item)
        return result


def get_clientes_diarios(anio: int, mes: int, sucursal: str = 'TODAS') -> list[dict]:
    """Clientes distintos por día; el total deduplica también entre sucursales."""
    inicio = date(anio, mes, 1)
    fin = date(anio, mes, monthrange(anio, mes)[1])
    ensure_ventas_detalle_table()
    ensure_articulos_table()
    suc_expr = "COALESCE(NULLIF(TRIM(v.sucursal), ''), '1')"
    filtro = f'AND {suc_expr} = %(sucursal)s' if sucursal != 'TODAS' else ''
    with pg_cursor() as cur:
        cur.execute(f"""
            SELECT v.fecha::text AS fecha,
                CASE WHEN GROUPING({suc_expr}) = 1 THEN 'TODAS'
                     ELSE {suc_expr} END AS sucursal_id,
                COUNT(DISTINCT {V_CLIENT_KEY}) AS clientes_unicos
            FROM ventas_detalle v
            LEFT JOIN articulos a ON v.id_articulo = a.id_articulo
            WHERE v.fecha BETWEEN %(inicio)s AND %(fin)s {filtro}
              AND ({IS_MERCADERIA} OR a.id_articulo IS NULL)
              AND ({V_IS_RMCYO} OR ({V_NOT_REMITO}))
            GROUP BY GROUPING SETS ((v.fecha, {suc_expr}), (v.fecha))
            ORDER BY v.fecha, sucursal_id
        """, {'inicio': inicio, 'fin': fin, 'sucursal': sucursal})
        return [dict(row) for row in cur.fetchall()]
