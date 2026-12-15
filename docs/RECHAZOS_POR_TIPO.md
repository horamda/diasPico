# Rechazos por tipo en la aplicación

## Criterio común

- **Total / completo**: rechazo físico, motivo habilitado (`tomar=true`) y marca
  afirmativa en todas las líneas del comprobante. La identidad incluye empresa, sucursal, documento, letra, serie y número.
- **Parcial**: rechazo físico con motivo habilitado, sin marca afirmativa de total en ninguna línea del comprobante.
  Se conserva la interpretación de marcas vacías/no afirmativas de la app.
- **Combinado**: ambos tipos. Cantidades e importes se suman; clientes se cuentan
  sin duplicar por fecha y sucursal. `clientes_en_ambos` explica el solapamiento.
- Sólo mercadería, excluyendo remitos/comodatos. La clasificación usa la
  configuración vigente de motivos, igual que el exportador mensual.
- Bases: ventas, volumen y clientes/día del período. Porcentajes calculados sobre
  datos sin redondear; el redondeo a dos decimales sólo se aplica al resultado.
  Sin denominador se muestra **Sin base**, no un cero inventado.
- Las marcas se evalúan sobre todas las líneas del comprobante antes de filtrar artículos o motivos. Si son contradictorias, queda **en revisión**, fuera de completos y parciales. Combinado conserva su volumen y el aviso explica la diferencia.
- Los comprobantes se cuentan por identidad y sucursal. Clientes/día sigue siendo una métrica separada: un cliente puede tener documentos completos y otros parciales.
- Identidad incompleta: líneas en revisión, sin inventar un número de comprobante.
- El Excel separa completos y parciales con motivos habilitados en dos hojas diarias; la tercera acumula ambos con todos los motivos. Clientes/día y comprobantes se cuentan por separado; casos en revisión quedan excluidos del acumulado.

## Pantallas revisadas

| Vista | Presentación |
|---|---|
| Indicadores del mes | Tarjetas completas, parciales y combinadas de bultos, HL, clientes/día e importe; RMCYO desplegable |
| Calendario / detalle diario | Desglose del día y gráficos de tres series |
| Tabla diaria / histórico mensual | Cantidades y porcentajes de los tres tipos en cada celda de rechazo |
| Pestaña Rechazos | Tarjetas del período analizado y del rango de rankings; clientes por tipo también en motivos |
| Rankings por cliente y motivo | Cantidades completas, parciales y combinadas; sin tasas sobre ventas no consultadas |
| Portal | Tarjetas separadas de HL y clientes; indicadores anteriores identificados como combinados |
| Reporte de picos | Página adicional con desglose; slide original identifica las tasas combinadas |
| Ficha de cliente en segmentación | Desglose del período configurado, obtenido de la fuente; score histórico identificado como combinado |
| Simulación / planificación | Entradas y resultados anteriores identificados como combinados; no se inventa un reparto de una tasa ingresada manualmente |

NDS, objetivos y score mantienen el significado combinado. Las tarjetas completas
usan el mismo criterio que la hoja principal del **Excel mensual de rechazos**,
Completos logísticos. Parciales logísticos usa los mismos motivos habilitados. La hoja adicional Acumulado todos incluye completos y parciales de todos los motivos.

## API

`GET /api/rechazos/desglose?desde=2026-11-01&hasta=2026-11-30&sucursal=1`

Acepta `cliente` opcional. Devuelve fechas, sucursal y `rechazos_desglose` con
`base`, `completos`, `parciales`, `combinados` y `clientes_en_ambos`.
Cada tipo contiene `bultos`, `hl`, `pedidos` (clientes/día), `comprobantes`, `importe` y sus `pct_*`. `inconsistentes` expone los rechazos pendientes de revisión; `lineas_sin_comprobante` informa identidades incompletas.

Calendario, KPIs, histórico y análisis incluyen el mismo objeto como campo
aditivo. RMCYO tiene bases propias. Los rankings incluyen cantidades por tipo
pero omiten bases/porcentajes, porque su consulta contiene sólo líneas rechazadas.
Los campos preexistentes de rechazo siguen siendo combinados. La clave de
cliente/día incluye sucursal para evitar colisiones en la opción Todas.

## Referencia verificada

Noviembre 2026, Casa Central, luego de actualizar el maestro de artículos y recargar el archivo el 15/12/2026:

| Métrica | Completos | Parciales | Combinados |
|---|---:|---:|---:|
| Comprobantes | 68 | 205 | 273 |
| Clientes/día | 66 | 198 | 264 |
| HL | 40,802 | 31,240 | 72,042 |
| Bultos | 419,17 | 334,58 | 753,75 |

Sin comprobantes en revisión en ese mes/sucursal. El conteo de comprobantes de
la web mantiene mercadería y motivos habilitados; no equivale a los pedidos
internos del sistema de origen, cuyo identificador no está en el archivo BASE.
