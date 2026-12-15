# Excel mensual de rechazos

En la pestaña **Rechazos**, seleccionar mes y sucursal en **Excel mensual de rechazos**.
La opción Todas genera tres hojas por sucursal, con nombre e identificador en el encabezado.

`GET /api/rechazos/mensual/export?mes=2026-07&sucursal=2`

- `mes`: obligatorio, `YYYY-MM`.
- `sucursal`: identificador del catálogo o `TODAS` (predeterminado).
- Respuesta: archivo XLSX. Parámetros inválidos: HTTP 400.

## Contenido

Tres hojas por sucursal, respetando mes y sucursal:

1. **Completos logísticos**: completos con motivos habilitados para logística.
2. **Parciales logísticos**: parciales con los mismos motivos habilitados.
3. **Acumulado todos**: completos + parciales sin filtrar motivos, habilitados y deshabilitados.

Las primeras dos hojas muestran todos los días del mes, base, rechazado y porcentaje
para HL, clientes/día, importe neto, bultos y comprobantes. La tercera contiene un
resumen mensual por tipo y el acumulado sin duplicar. Los comprobantes mensuales
se cuentan distintos, no sumando los conteos diarios. Los porcentajes mensuales
dividen totales. Excel recalcula las fórmulas al abrir.

Todas mantienen mercadería y excluyen remitos/COMOD. La clasificación agrupa
empresa, sucursal, documento, letra, serie y número antes de filtrar motivos y
artículos. Todas las marcas afirmativas: completo; ninguna: parcial. Marcas
contradictorias o identidad incompleta quedan en revisión, fuera de ambos tipos
y del acumulado, con advertencias de calidad.

Clientes/día y comprobantes son medidas diferentes. Un cliente puede tener ambos
tipos de comprobante: el acumulado cuenta la unión. Los denominadores conservan
toda la operación; los importes provienen de origen, sin prorrateo. Se advierten
faltantes. Los motivos corresponden a la configuración vigente.

Referencia noviembre 2026, Casa Central:

| Hoja | HL rechazados | Bultos rechazados | Importe rechazado | Clientes/día | Comprobantes |
|---|---:|---:|---:|---:|---:|
| Completos logísticos | 40,802 | 419,17 | 8.628.011,91 | 66 | 68 |
| Parciales logísticos | 31,240 | 334,58 | 4.944.377,22 | 198 | 205 |
| Acumulado todos | 129,451 | 1.480,99 | 23.222.088,70 | 295 | 308 |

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
