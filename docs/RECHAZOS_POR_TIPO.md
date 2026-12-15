# Rechazos por tipo en la aplicación

## Criterio común

- **Total / completo**: rechazo físico, motivo habilitado (`tomar=true`) y marca
  afirmativa de rechazo total en la línea.
- **Parcial**: rechazo físico con motivo habilitado, sin marca afirmativa de total.
  Se conserva la interpretación de marcas vacías/no afirmativas de la app.
- **Combinado**: ambos tipos. Cantidades e importes se suman; clientes se cuentan
  sin duplicar por fecha y sucursal. `clientes_en_ambos` explica el solapamiento.
- Sólo mercadería, excluyendo remitos/comodatos. La clasificación usa la
  configuración vigente de motivos, igual que el exportador mensual.
- Bases: ventas, volumen y clientes/día del período. Porcentajes calculados sobre
  datos sin redondear; el redondeo a dos decimales sólo se aplica al resultado.
  Sin denominador se muestra **Sin base**, no un cero inventado.
- La marca aplica a la línea; no acredita rechazo de toda la compra del cliente.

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
que sigue excluyendo parciales en ambas hojas.

## API

`GET /api/rechazos/desglose?desde=2026-11-01&hasta=2026-11-30&sucursal=1`

Acepta `cliente` opcional. Devuelve fechas, sucursal y `rechazos_desglose` con
`base`, `completos`, `parciales`, `combinados` y `clientes_en_ambos`.
Cada tipo contiene `bultos`, `hl`, `pedidos`, `importe` y sus `pct_*`.

Calendario, KPIs, histórico y análisis incluyen el mismo objeto como campo
aditivo. RMCYO tiene bases propias. Los rankings incluyen cantidades por tipo
pero omiten bases/porcentajes, porque su consulta contiene sólo líneas rechazadas.
Los campos preexistentes de rechazo siguen siendo combinados. La clave de
cliente/día incluye sucursal para evitar colisiones en la opción Todas.

## Referencia verificada

Noviembre 2026, Casa Central:

| Métrica | Completos | Parciales | Combinados |
|---|---:|---:|---:|
| Clientes/día | 63 | 190 | 253 |
| HL | 29,168 | 30,677 | 59,845 |
| Bultos | 316,42 | 328,08 | 644,50 |
| % clientes/día | 1,90 | 5,74 | 7,65 |

Sin solapamiento de clientes/día entre tipos en ese mes/sucursal. Otros períodos
sí pueden tenerlo; los conteos parciales nunca se obtienen por resta.
