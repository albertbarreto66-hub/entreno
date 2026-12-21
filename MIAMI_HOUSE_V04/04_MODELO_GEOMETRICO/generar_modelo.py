"""Escribe house-model.json. Coordenadas en metros: X ancho (0-10), Z profundidad de la vivienda
(0 = fachada, que es Z=6 del terreno). Medidas de ambientes a eje/filo de muro."""
import json, pathlib
def R(i, n, x0, z0, x1, z1, t, suite=None): return dict(id=i, nombre=n, rect=[x0, z0, x1, z1], tipo=t, suite=suite)
def stair(z0): return R("esc", "Escalera", 0, z0, 2.4, z0 + 3.4, "escalera")

# A: tres suites arriba; la master avanza 5 m sobre el quincho
A = dict(nombre="Tres suites arriba", casa_fondo=15,
 PB=dict(ambientes=[R("oficina","Oficina",0,0,3.6,4.4,"oficina"), R("acceso","Acceso",3.6,0,6,4.4,"circulacion"), R("gym","Gimnasio",6,0,10,4.4,"gimnasio"),
   R("hall","Hall",0,4.4,6,6.4,"circulacion"), R("visitas","Baño visitas",6,4.4,8.2,7.8,"bano_visitas"), R("lav","Lavadero",8.2,4.4,10,7.8,"lavadero"),
   R("living","Living-comedor",2.4,6.4,6,15,"living"), R("living_b","Living",0,6.4,2.4,9.6,"living"), stair(9.6), R("living_c","Living",0,13,2.4,15,"living"),
   R("cocina","Cocina",6,7.8,10,15,"cocina")],
  abiertos=[["acceso","hall"],["hall","living"],["hall","living_b"],["living","living_b"],["living","living_c"],["esc","living_b"]],
  puertas=[["acceso","oficina"],["acceso","gym"],["hall","visitas"],["cocina","lav"],["living","cocina"]]),
 PA=dict(ambientes=[R("s2","Suite 2",0,0,5,4.4,"dormitorio","s2"), R("v2","Vestidor 2",0,4.4,1.85,8.4,"vestidor","s2"), R("d2","Paso 2",1.85,4.4,3,8.4,"circulacion","s2"), R("b2","Baño 2",3,4.4,5,8.4,"bano","s2"),
   R("s3","Suite 3",5,0,10,4.4,"dormitorio","s3"), R("b3","Baño 3",5,4.4,7,8.4,"bano","s3"), R("d3","Paso 3",7,4.4,8.15,8.4,"circulacion","s3"), R("v3","Vestidor 3",8.15,4.4,10,8.4,"vestidor","s3"),
   R("hall","Galería",0,8.4,10,9.6,"circulacion"), stair(9.6), R("vacio_b","Vacío",0,13,2.4,15,"vacio"), R("vacio","Vacío doble altura",2.4,9.6,4.3,15,"vacio"),
   R("d1","Paso master",4.3,9.6,5.8,15,"circulacion","s1"), R("v1","Vestidor master",5.8,9.6,10,12.3,"vestidor","s1"), R("b1","Baño master",5.8,12.3,10,15,"bano","s1"),
   R("s1","Master suite",4.3,15,10,20,"master","s1")],
  abiertos=[["esc","hall"]],
  puertas=[["hall","d2"],["d2","s2"],["d2","v2"],["d2","b2"],["hall","d3"],["d3","s3"],["d3","v3"],["d3","b3"],["hall","d1"],["d1","s1"],["d1","v1"],["d1","b1"]]),
 balcon=[4.3,20,10,21.4])

# B: master y una suite arriba, la otra suite abajo. Todo dentro de 10 x 15
B = dict(nombre="Una suite abajo", casa_fondo=15,
 PB=dict(ambientes=[R("oficina","Oficina",0,0,3.4,4.4,"oficina"), R("acceso","Acceso",3.4,0,5,4.4,"circulacion"), R("s3","Suite 3",5,0,10,4.4,"dormitorio","s3"),
   R("b3","Baño 3",5,4.4,7,8.4,"bano","s3"), R("d3","Paso 3",7,4.4,8.15,8.4,"circulacion","s3"), R("v3","Vestidor 3",8.15,4.4,10,8.4,"vestidor","s3"),
   R("visitas","Baño visitas",0,4.4,2.2,6.4,"bano_visitas"), R("lav","Lavadero",2.2,4.4,3.8,6.4,"lavadero"), R("hall","Hall",3.8,4.4,5,6.4,"circulacion"),
   R("living_b","Living",0,6.4,5,8.4,"living"), R("living_d","Living",0,8.4,2.4,9.6,"living"), R("living","Living-comedor",2.4,8.4,6.3,15,"living"), stair(9.6), R("living_c","Living",0,13,2.4,15,"living"),
   R("cocina","Cocina",6.3,8.4,10,15,"cocina")],
  abiertos=[["acceso","hall"],["hall","living_b"],["living_b","living"],["living_b","living_d"],["living","living_d"],["living","living_c"],["esc","living_d"]],
  puertas=[["acceso","oficina"],["acceso","s3"],["s3","d3"],["d3","v3"],["d3","b3"],["hall","lav"],["living_b","visitas"],["living","cocina"]]),
 PA=dict(ambientes=[R("s2","Suite 2",0,0,4.6,4.45,"dormitorio","s2"), R("v2","Vestidor 2",0,4.45,2.2,7.85,"vestidor","s2"), R("b2","Baño 2",2.2,4.45,4.6,7.85,"bano","s2"),
   R("gym","Gimnasio",4.6,0,10,3.2,"gimnasio"), R("d1","Paso master",4.6,3.2,5.8,9.8,"circulacion"), R("v1","Vestidor master",5.8,3.2,7.85,9.8,"vestidor","s1"), R("b1","Baño master",7.85,3.2,10,9.8,"bano","s1"),
   R("hall","Galería",0,7.85,4.6,9.6,"circulacion"), stair(9.6), R("vacio_b","Vacío",0,13,2.4,15,"vacio"), R("vacio","Vacío doble altura",2.4,9.6,4.6,15,"vacio"),
   R("s1","Master suite",4.6,9.8,10,15,"master","s1")],
  abiertos=[["esc","hall"],["hall","d1"]],
  puertas=[["d1","s2"],["s2","v2"],["s2","b2"],["d1","gym"],["d1","s1"],["s1","v1"],["s1","b1"]]),
 balcon=[4.6,15,10,16.4])

# C: la B con 2 m más de fondo
import copy
C = copy.deepcopy(B); C.update(nombre="B ampliada a 17 m", casa_fondo=17, balcon=[4.6,17,10,18.4])
for f in ("PB", "PA"):
    for a in C[f]["ambientes"]:
        x0, z0, x1, z1 = a["rect"]
        if z1 == 15: a["rect"][3] = 17
        if a["id"] in ("living_c", "vacio_b"): a["rect"][1] = 13

m = dict(version="V04", unidad="m", estado="ANTEPROYECTO CONCEPTUAL, no apto para construir. Sujeto a mensura y normativa.",
 terreno=dict(ancho=10, largo=40), retiro_frente=6, quincho_fondo=5, piscina=[3.5, 8],
 muros=dict(exterior=0.2, interior=0.12), alturas=dict(piso_a_piso=3.0, libre=2.7, doble=5.7),
 escalera=dict(contrahuellas=17, huella=0.28, ancho_tramo=1.05),
 opciones=dict(A=A, B=B, C=C))
pathlib.Path(__file__).with_name("house-model.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
