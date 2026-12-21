# Miami House V04 — anteproyecto conceptual (no apto para construir)

Tres suites con vestidor y baño con bidet, cocina independiente, lote de 10 x 40 m.
Reemplaza el programa de `../MIAMI_HOUSE_3D` (V03), que se conserva.

- `04_MODELO_GEOMETRICO/generar_modelo.py` escribe `house-model.json`, fuente única de medidas.
- `03_PLANOS/planos.py` valida geometría y superficies y dibuja planos, implantación y corte.

Uso: `python3 04_MODELO_GEOMETRICO/generar_modelo.py && python3 03_PLANOS/planos.py`

Estado: distribución B aprobada. `07_SIMULADOR` tiene la muestra 3D (living-comedor, cocina y master suite), pendiente de aprobación de calidad.
Para correrlo: bajar recursos con `fetch_assets.py` y servir la carpeta junto con una copia de `house-model.json`. Repositorio público: no agregar fotos, ubicación ni presupuesto.
