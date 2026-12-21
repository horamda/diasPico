"""Relación operativa de localidades y sucursales indicada por logística."""
import unicodedata

ORDEN_LOCALIDADES = (
    'GENERAL LAVALLE', 'SAN CLEMENTE DEL TUYU', 'LAS TONINAS',
    'SANTA TERESITA', 'MAR DEL TUYU', 'COSTA DEL ESTE', 'AGUAS VERDES',
    'LA LUCILA DEL MAR', 'COSTA AZUL', 'SAN BERNARDO DEL TUYU',
    'PARAJE PAVON', 'MAR DE AJO', 'NUEVA ATLANTIS',
)
ORDEN_POR_LOCALIDAD = {nombre: 12 - indice for indice, nombre in enumerate(ORDEN_LOCALIDADES)}


def clave_localidad(value):
    nombre = normalizar_nombre(value)
    return (-ORDEN_POR_LOCALIDAD.get(nombre, -1), nombre)


def normalizar_nombre(value):
    value = ' '.join(str(value or '').upper().split())
    return ''.join(c for c in unicodedata.normalize('NFD', value)
                   if not unicodedata.combining(c))


SUCURSAL_POR_LOCALIDAD = {
    'GENERAL LAVALLE': 'CASA CENTRAL',
    'CASTELLI': 'CHASCOMUS', 'CHASCOMUS': 'CHASCOMUS',
    'GENERAL BELGRANO': 'CHASCOMUS', 'LEZAMA': 'CHASCOMUS',
    'PILA': 'CHASCOMUS', 'RANCHOS': 'CHASCOMUS',
    'SEVIGNE': 'CHASCOMUS', 'VILLANUEVA': 'CHASCOMUS',
    'DOLORES': 'DOLORES', 'ESQUINA DE CROTTO': 'DOLORES',
    'GENERAL CONESA': 'DOLORES', 'GENERAL GUIDO': 'DOLORES',
    'LAS ARMAS': 'DOLORES', 'MAIPU': 'DOLORES', 'SANTO DOMINGO': 'DOLORES',
}


def sucursal_entrega(localidad, fallback=None):
    return SUCURSAL_POR_LOCALIDAD.get(normalizar_nombre(localidad),
                                      normalizar_nombre(fallback) or 'SIN ASIGNAR')
