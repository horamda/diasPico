# Excel mensual de rechazos

En la pestaña **Rechazos**, seleccionar mes y sucursal en **Excel mensual de rechazos**.
La opción Todas genera un par de hojas por sucursal, con nombre e identificador en el encabezado.

`GET /api/rechazos/mensual/export?mes=2026-07&sucursal=2`

- `mes`: obligatorio, `YYYY-MM`.
- `sucursal`: identificador del catálogo o `TODAS` (predeterminado).
- Respuesta: archivo XLSX. Parámetros inválidos: HTTP 400.

## Contenido

**Rechazos completos**: fechas del mes, HL, clientes/día e importe neto, cantidades
rechazadas completas y sus porcentajes. Usa únicamente motivos computables de la app.

**Detalle**: bloques de HL, clientes/día, importes y bultos. Cada bloque muestra
únicamente rechazos completos, con porcentajes diarios y mensuales. Incluye
dos alcances claramente separados: motivos computables y todos los motivos para
conciliación. Este último no modifica el criterio de la hoja principal.

Ambos alcances usan mercadería y excluyen remitos/comodatos como la app. La marca
`rechazo_total` se interpreta con la misma expresión del dashboard. Una línea
completa no acredita que toda la compra del cliente/día haya sido rechazada.

Un pedido es un cliente distinto por fecha y sucursal. Los rechazos parciales no
se suman ni se muestran en ninguna hoja. Un cliente con líneas completas y parciales
cuenta una vez entre los completos; sólo sus líneas completas aportan cantidades
rechazadas. Los denominadores conservan toda la operación del período. Los importes
salen de los campos de origen, sin prorrateo.

Las sumas usan precisión de origen y los porcentajes mensuales dividen totales,
sin promediar porcentajes diarios. Sin denominador, el porcentaje queda vacío.
Se incluyen todos los días del mes; días sin registros aparecen en cero. Si todo
el mes está vacío se informa en la principal. Los faltantes de importes
se informan en Detalle y generan una advertencia en la principal.

La clasificación de motivos es la configuración actual, no una foto histórica.
El libro contiene fórmulas que Excel recalcula al abrir.

## Validación de referencia

Julio 2026, Dolores, base consultada durante la implementación:

| Alcance | Clientes/día completos | HL completos | Importe completo |
|---|---:|---:|---:|
| Computables | 63 | 26,011 | 4.814.954,05 |
| Todos los motivos | 65 | 44,154 | 11.271.193,52 |

La captura de referencia coincide con clientes e importes completos de todos los
motivos; sus 51,812 HL incluyen además parciales. Por ello no se reproduce esa
mezcla de criterios en la principal. Los denominadores de la captura también
difieren de la base actual y no se consideran conciliados.
