# Miami House — anteproyecto conceptual

No apto para construir. Carpeta independiente del resto del repositorio.

- `04_MODELO_ARQUITECTONICO/house-model.json`: fuente única de medidas (metros), dos distribuciones A y B, cada dormitorio con baño y vestidor.
- `03_PLANOS/planos.py`: valida el modelo y dibuja los planos SVG. Uso: `python3 03_PLANOS/planos.py`.

- `07_SIMULADOR/`: recorrido 3D de la opción A (Three.js). `python3 fetch_assets.py` baja texturas y muebles CC0 a `assets/` (no se versionan). Para verlo en local, copiar `house-model.json` junto a `index.html` y servir la carpeta por HTTP.

Este repositorio es público: no agregar fotos, ubicación ni presupuesto de la propiedad.
