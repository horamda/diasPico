"""Selecciona pares completos por resolución decimal; no certifica exactitud GPS."""
from decimal import Decimal, InvalidOperation


def coordenadas_precisas(row, *, area_rutas=False):
    candidatos = []
    # En empate se conserva la ubicación de entrega.
    for x, y in [('coord_x_entrega', 'coord_y_entrega'), ('coord_x', 'coord_y')]:
        try:
            lon, lat = (Decimal(str(row.get(k)).strip().replace(',', '.')) for k in (x, y))
        except (InvalidOperation, ValueError):
            continue
        if not (lat.is_finite() and lon.is_finite() and -90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        if not lat or not lon:
            continue
        if area_rutas and not (-41.5 < lat < -33 and -63.5 < lon < -56):
            continue
        # El eje menos preciso limita la resolución del par. Los ceros de
        # relleno no hacen más precisa una coordenada redondeada.
        precision = min(max(0, -v.normalize().as_tuple().exponent) for v in (lat, lon))
        candidatos.append((precision, (float(lat), float(lon))))
    return max(candidatos, key=lambda c: c[0])[1] if candidatos else None
