"""Agregados comunes, sin redondear antes de calcular porcentajes."""

RECHAZO_LINEA_TOTAL_FLAG = (
    "LOWER(TRIM(COALESCE(v.rechazo_total, ''))) IN "
    "('si', 'sí', 's', 'yes', 'y', 'true', '1', 'x')"
)
def documento_key(alias='v'):
    # Array evita colisiones entre campos; empresa y sucursal son parte de la identidad.
    campos = [f"COALESCE(NULLIF(TRIM({alias}.sucursal),''),'1')",
              f"COALESCE(NULLIF(TRIM({alias}.empresa),''),'1')"]
    campos += [f"UPPER(TRIM(COALESCE({alias}.{campo},'')))"
               for campo in ('documento', 'letra', 'serie', 'numero')]
    return 'ARRAY[' + ','.join(campos) + ']'


DOCUMENTO_KEY = documento_key()
DOCUMENTO_VALIDO = "(NULLIF(TRIM(v.documento),'') IS NOT NULL AND NULLIF(TRIM(v.numero),'') IS NOT NULL)"
COMPROBANTE_KEY = f'CASE WHEN {DOCUMENTO_VALIDO} THEN {DOCUMENTO_KEY} END'
DOCUMENTO_INDEX_SQL = f'CREATE INDEX IF NOT EXISTS idx_ventas_rechazo_documento ON ventas_detalle (({documento_key("ventas_detalle")}))'
_flag = RECHAZO_LINEA_TOTAL_FLAG.replace('v.', 'vd.')
DOCUMENTO_JOIN = f"""
LEFT JOIN LATERAL (
    SELECT CASE WHEN BOOL_AND({_flag}) THEN TRUE
                WHEN NOT BOOL_OR({_flag}) THEN FALSE ELSE NULL END AS completo
    FROM ventas_detalle vd
    WHERE {documento_key('vd')} = {DOCUMENTO_KEY}
      AND (COALESCE(v.bultos_rechazados,0)>0 OR COALESCE(v.unidad_medida_rechazado,0)>0
           OR COALESCE(v.unidad_paquete_rechazado,0)>0)
) rd ON TRUE
"""
# Marcas contradictorias o identidad incompleta: revisión, nunca ambos tipos.
RECHAZO_TOTAL_FLAG = f'(CASE WHEN {DOCUMENTO_VALIDO} THEN rd.completo ELSE NULL END)'
METRICAS = ('bultos', 'hl', 'pedidos', 'comprobantes', 'importe')
TIPOS = ('completos', 'parciales', 'combinados', 'inconsistentes')


def select_desglose(is_rec, pedido_key, prefix='rec', base_condition='TRUE'):
    condiciones = {'base': base_condition, 'completos': f'({is_rec} AND {RECHAZO_TOTAL_FLAG})',
                   'parciales': f'({is_rec} AND NOT {RECHAZO_TOTAL_FLAG})', 'combinados': is_rec,
                   'inconsistentes': f'({is_rec} AND {RECHAZO_TOTAL_FLAG} IS NULL)'}
    campos = {'bultos': ('bultos', 'bultos_rechazados'),
              'hl': ('unidad_medida', 'unidad_medida_rechazado'),
              'importe': ('importe_neto', 'importe_neto_rechazado')}
    parts = []
    for tipo, condicion in condiciones.items():
        parts.append(f'COUNT(DISTINCT CASE WHEN {condicion} THEN {pedido_key} END) AS {prefix}_{tipo}_pedidos')
        parts.append(f'COUNT(DISTINCT CASE WHEN {condicion} THEN {COMPROBANTE_KEY} END) AS {prefix}_{tipo}_comprobantes')
        for metrica, (base, rechazo) in campos.items():
            campo = base if tipo == 'base' else rechazo
            parts.append(f'SUM(CASE WHEN {condicion} THEN COALESCE(v.{campo},0) ELSE 0 END) AS {prefix}_{tipo}_{metrica}')
    parts.append(f'COUNT(DISTINCT CASE WHEN {is_rec} AND {RECHAZO_TOTAL_FLAG} IS NOT NULL THEN {pedido_key} END) AS {prefix}_clasificados_pedidos')
    parts.append(f'COUNT(*) FILTER (WHERE {base_condition} AND NOT {DOCUMENTO_VALIDO}) AS {prefix}_lineas_sin_comprobante')
    return ',\n'.join(parts)


def desglose(row, prefix='rec'):
    if f'{prefix}_base_pedidos' not in row:
        return None
    result = {}
    for tipo in ('base', *TIPOS):
        result[tipo] = {}
        for metrica in METRICAS:
            value = float(row.get(f'{prefix}_{tipo}_{metrica}') or 0)
            result[tipo][metrica] = int(value) if metrica in ('pedidos', 'comprobantes') else round(value, 4 if metrica != 'importe' else 2)
            if tipo != 'base':
                base = float(row.get(f'{prefix}_base_{metrica}') or 0)
                result[tipo]['pct_' + metrica] = round(value / base * 100, 2) if base else None
    result['clientes_en_ambos'] = (result['completos']['pedidos'] + result['parciales']['pedidos']
                                  - int(row.get(f'{prefix}_clasificados_pedidos', result['combinados']['pedidos']) or 0))
    result['lineas_sin_comprobante'] = int(row.get(f'{prefix}_lineas_sin_comprobante') or 0)
    if prefix == 'rec' and 'rmcyo_base_pedidos' in row:
        result['rmcyo'] = desglose(row, 'rmcyo')
    return result


def sumar_desgloses(rows):
    """Sólo grupos disjuntos en fecha/sucursal (por ejemplo, meses o días)."""
    total = {}
    for row in rows:
        for key, value in row.items():
            if key.startswith(('rec_', 'rmcyo_base_', 'rmcyo_completos_', 'rmcyo_parciales_', 'rmcyo_combinados_', 'rmcyo_inconsistentes_', 'rmcyo_clasificados_', 'rmcyo_lineas_')):
                total[key] = total.get(key, 0) + (value or 0)
    return desglose(total)


def solo_rechazados(row):
    """Para rankings filtrados por rechazo: no inferir tasas sobre ventas ausentes."""
    result = desglose(row)
    if result is None:
        return None
    result.pop('base', None)
    for tipo in TIPOS:
        for key in list(result[tipo]):
            if key.startswith('pct_'):
                del result[tipo][key]
    return result
