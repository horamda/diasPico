# Reporte de litro retornable

Solapa **Litro retornable** en `/dias-pico`. Permite consultar el historial,
filtrar fechas/sucursal/calibre y exportar CSV mensual o diario. El selector de
mes del detalle diario también limita su exportación.

## Endpoint externo

`GET /api/v1/integracion/logistica/litro-retornable`

Autenticación existente de integración: `X-API-Key` o `Authorization: Bearer`.
Se admite `LOGISTICS_INTEGRATION_API_KEY` o `INTEGRATION_API_KEY`, configuradas
en el servidor. Guardar la clave en el backend de la aplicación consumidora;
no incorporarla al JavaScript del navegador ni a la URL.

```bash
curl --get 'https://web-production-f968ec.up.railway.app/api/v1/integracion/logistica/litro-retornable' \
  --header "X-API-Key: $LOGISTICS_API_KEY" \
  --data-urlencode 'desde=2026-01-01' \
  --data-urlencode 'hasta=2026-12-21' \
  --data-urlencode 'sucursal=TODAS' \
  --data-urlencode 'empresa_id=1' \
  --data-urlencode 'calibre=litro'
```

| Parámetro | Descripción |
|---|---|
| `desde`, `hasta` | Fechas inclusivas `YYYY-MM-DD`. Enviar ambas o ninguna. Sin fechas: historial disponible de la selección. Máximo 3.660 días. |
| `sucursal` | Código de origen: `1` Casa Central, `2` Dolores, o `TODAS` (predeterminado). |
| `empresa_id` | Código de empresa; predeterminado `1`. |
| `calibre` | `litro`: 970, 985 y 1.000 ml (predeterminado); `1000`: solo 1.000 ml. |

## Respuesta JSON

- `api_version`, `generado_en`: versión y fecha UTC de consulta.
- `filtros`: período efectivo, empresa, sucursal, calibres y `botellas_por_cajon: 12`.
- `totales`: `cajones_facturados`, `cajones_rechazados`, `cajones_netos`, `lineas`.
- `diario`: mismos valores por `fecha`, `sucursal`, `sucursal_nombre`.
- `mensual`: mismos valores por `mes` (`YYYY-MM`), sucursal; incluye
  `dias_con_registro` y `promedio_diario_con_registro` de cajones netos.
- `articulos`: códigos, descripción, calibre, unidades por bulto y totales incluidos.
- `cobertura`: primera/última fecha de **ventas generales** cargadas por sucursal;
  no certifica carga completa de un mes ni existencia de ventas de este calibre.
- `sucursales`, `criterios`: catálogo de sucursales y reglas de cálculo.

Los números se devuelven como números JSON con hasta 4 decimales. Las sumas se
calculan antes del redondeo. No hay paginación: devuelve el período completo dentro
del límite. Sin filas no significa cero ventas. Una consulta sin movimientos
devuelve listas vacías y totales cero. La respuesta no se guarda en caché.

## Criterios

Cerveza de tipo `MERCADERIA`, descripción que contiene `RET` o termina en
`1000RE` (truncamiento del maestro), y calibre calculado como
`valor_unidad_medida × 100000 / unidades_por_bulto`, redondeado al ml.
Se excluyen envases, esqueletos y descartables. La clasificación depende del
maestro vigente; los artículos incluidos se muestran para revisión.

Se suman documentos `FCVTA` y `PRVTA`; se excluyen remitos, comodatos, `RMCYO`
y otros tipos. Incluye líneas sin cargo dentro de facturas/preventas.
`cajones_facturados = bultos × unidades_por_bulto / 12`;
`cajones_rechazados = bultos_rechazados × unidades_por_bulto / 12`;
`cajones_netos = facturados − rechazados`.
Se conservan fracciones y signos. No se descuentan nuevamente notas de crédito
ni se infieren entregas reales. La fecha es la del movimiento registrado.

Errores: `400` parámetros inválidos; `401` clave ausente/inválida;
`503` integración sin clave configurada; `500` fallo de consulta.

El panel consulta `/api/articulos/litro-retornable` con sesión del portal;
no necesita exponer la clave externa. Ambos endpoints usan el mismo cálculo.
