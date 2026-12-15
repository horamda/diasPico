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

**Detalle**: bloques de HL, clientes/día, importes, bultos y comprobantes. Cada bloque muestra
únicamente rechazos completos, con porcentajes diarios y mensuales. Incluye
dos alcances claramente separados: motivos computables y todos los motivos para
conciliación. Este último no modifica el criterio de la hoja principal.

Ambos alcances usan mercadería y excluyen remitos/comodatos como la app.
La clasificación es por comprobante completo, agrupando empresa, sucursal,
documento, letra, serie y número antes de filtrar artículos y motivos.
Todas sus líneas deben tener marca afirmativa para clasificarlo completo.
Marcas contradictorias o identidad incompleta quedan en revisión y no se exportan
como completos; se informa la incidencia en calidad de datos.

Clientes/día es una medida distinta del conteo de comprobantes. La principal
conserva clientes/día y Detalle agrega un bloque específico de comprobantes.
Un cliente puede tener varios comprobantes distintos en el día. Sólo los
completos computables aportan cantidades e importes rechazados al Excel.
Los denominadores conservan toda la operación del período.
Los importes salen de los campos de origen, sin prorrateo.

Las sumas usan precisión de origen y los porcentajes mensuales dividen totales,
sin promediar porcentajes diarios. Sin denominador, el porcentaje queda vacío.
Se incluyen todos los días del mes; días sin registros aparecen en cero. Si todo
el mes está vacío se informa en la principal. Los faltantes de importes
se informan en Detalle y generan una advertencia en la principal.

La clasificación de motivos es la configuración actual, no una foto histórica.
El libro contiene fórmulas que Excel recalcula al abrir.

## Acumulado de todos los motivos

La tercera hoja **Acumulado todos** muestra el mes y la sucursal seleccionados,
con base, completos, parciales, acumulado sin duplicar, porcentaje y casos en
revisión. Incluye motivos habilitados y deshabilitados, mantiene mercadería y
excluye remitos/COMOD. Los casos en revisión quedan separados del acumulado.
Comprobantes y clientes/día se cuentan de forma distinta a nivel mensual; el
acumulado de clientes no se obtiene sumando completos y parciales.
Con Todas se genera una tercera hoja para cada sucursal.

Referencia noviembre 2026, Casa Central: 1.480,99 bultos rechazados,
129,451 HL, $23.222.088,70, 295 clientes/día y 308 comprobantes.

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
