"""Agregados comunes, sin redondear antes de calcular porcentajes."""

RECHAZO_TOTAL_FLAG = (
    "LOWER(TRIM(COALESCE(v.rechazo_total, ''))) IN "
    "('si', 'sí', 's', 'yes', 'y', 'true', '1', 'x')"
)
METRICAS = ('bultos', 'hl', 'pedidos', 'importe')
TIPOS = ('completos', 'parciales', 'combinados')


def select_desglose(is_rec, pedido_key, prefix='rec', base_condition='TRUE'):
    condiciones = {'base': base_condition, 'completos': f'({is_rec} AND {RECHAZO_TOTAL_FLAG})',
                   'parciales': f'({is_rec} AND NOT {RECHAZO_TOTAL_FLAG})', 'combinados': is_rec}
    campos = {'bultos': ('bultos', 'bultos_rechazados'),
              'hl': ('unidad_medida', 'unidad_medida_rechazado'),
              'importe': ('importe_neto', 'importe_neto_rechazado')}
    parts = []
    for tipo, condicion in condiciones.items():
        parts.append(f'COUNT(DISTINCT CASE WHEN {condicion} THEN {pedido_key} END) AS {prefix}_{tipo}_pedidos')
        for metrica, (base, rechazo) in campos.items():
            campo = base if tipo == 'base' else rechazo
            parts.append(f'SUM(CASE WHEN {condicion} THEN COALESCE(v.{campo},0) ELSE 0 END) AS {prefix}_{tipo}_{metrica}')
    return ',\n'.join(parts)


def desglose(row, prefix='rec'):
    if f'{prefix}_base_pedidos' not in row:
        return None
    result = {}
    for tipo in ('base', *TIPOS):
        result[tipo] = {}
        for metrica in METRICAS:
            value = float(row.get(f'{prefix}_{tipo}_{metrica}') or 0)
            result[tipo][metrica] = int(value) if metrica == 'pedidos' else round(value, 4 if metrica != 'importe' else 2)
            if tipo != 'base':
                base = float(row.get(f'{prefix}_base_{metrica}') or 0)
                result[tipo]['pct_' + metrica] = round(value / base * 100, 2) if base else None
    result['clientes_en_ambos'] = (result['completos']['pedidos'] + result['parciales']['pedidos']
                                  - result['combinados']['pedidos'])
    if prefix == 'rec' and 'rmcyo_base_pedidos' in row:
        result['rmcyo'] = desglose(row, 'rmcyo')
    return result


def sumar_desgloses(rows):
    """Sólo grupos disjuntos en fecha/sucursal (por ejemplo, meses o días)."""
    total = {}
    for row in rows:
        for key, value in row.items():
            if key.startswith(('rec_', 'rmcyo_base_', 'rmcyo_completos_', 'rmcyo_parciales_', 'rmcyo_combinados_')):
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
