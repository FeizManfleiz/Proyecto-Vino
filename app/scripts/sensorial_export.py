# Entrena el modelo sensorial (ficha de cata -> P(premium)) y exporta sensorial.json para la app.
# Datos: Wine Enthusiast (winemag-data-130k-v2), CC BY-NC-SA 4.0. Premium = 90 puntos o más.
# Uso: python sensorial_export.py winemag-130k.csv sensorial.json
import sys, re, json, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.model_selection import KFold, StratifiedKFold, cross_val_predict
from sklearn.metrics import roc_auc_score, brier_score_loss, log_loss, mean_absolute_error

src, out = sys.argv[1], sys.argv[2]
d = pd.read_csv(src, encoding_errors='replace')
VAR = {'Cabernet Sauvignon': 'CS', 'Malbec': 'MA', 'Bonarda': 'BO', 'Syrah': 'SY'}
w = d[d.variety.isin(VAR)].dropna(subset=['description', 'points']).drop_duplicates(subset=['title', 'description']).copy()
w['desc'] = w.description.str.lower()
y = (w.points >= 90).astype(int).values
ar = (w.country == 'Argentina').values

# Ficha basada en el WSET Level 3 SAT: nariz, boca, taninos y textura, final, conclusión (BLIC + guarda).
# (id, etiqueta, ayuda, regex sobre la reseña en inglés)
SECCIONES = [
 ('vista', 'Vista', 'Lo que ves al inclinar la copa', [
  ('color_profundo', 'Color profundo / opaco', 'Púrpura o rubí intenso, no ves a través', r'\b(opaque|inky|saturated|deep (?:purple|ruby|garnet|color)|dark (?:purple|color))'),
  ('color_ligero', 'Color ligero / evolucionado', 'Pálido, teja o marrón en el borde', r'\b(pale|light (?:color|red|ruby)|brick\w*|brownish|browning|tawny)'),
 ]),
 ('nariz', 'Nariz', 'Lo que hueles en la copa', [
  ('frutos_negros', 'Frutos negros', 'Mora, cassis, cereza negra, arándano', r'\b(blackberr\w*|black cherr\w*|cassis|black ?currant\w*|black fruit\w*|black plum\w*|boysenberr\w*|blueberr\w*)'),
  ('frutos_rojos', 'Frutos rojos', 'Frambuesa, cereza, fresa, grosella', r'\b(raspberr\w*|red cherr\w*|red fruit\w*|strawberr\w*|red berr\w*|red ?currant\w*|cranberr\w*|(?<!black )cherr(?:y|ies))\b'),
  ('ciruela', 'Ciruela', 'Ciruela fresca o madura', r'\bplums?\b'),
  ('floral', 'Floral / violeta', 'Violeta, lavanda, pétalo de rosa', r'\b(violet\w*|floral|flower\w*|lavender|rose petal\w*)'),
  ('pimienta', 'Pimienta negra', 'Típica del Syrah', r'(?<!bell )(?<!green )\bpepper\w*'),
  ('especias', 'Especias dulces', 'Clavo, canela, anís, regaliz', r'\b(spic\w*|clove\w*|cinnamon|anise|licorice|nutmeg)'),
  ('mineral', 'Mineral / grafito', 'Piedra mojada, grafito, tiza', r'\b(mineral\w*|graphite|stony|slate|flint\w*|chalk\w*|wet stone)'),
  ('roble', 'Roble', 'Vainilla, tostado, ahumado, cedro', r'\b(vanilla|oak\w*|toast\w*|smok\w*|cedar)'),
  ('chocolate', 'Chocolate / café', 'Cacao, moka, espresso', r'\b(chocolat\w*|mocha|coffee|espresso|cocoa)'),
  ('terciarios', 'Cuero, tabaco, tierra', 'Notas de evolución en botella o barrica', r'\b(tobacco|leather\w*|earth\w*|forest floor|mushroom\w*|truffle\w*|cigar\w*)'),
  ('sobremaduro', 'Sobremaduro / mermelada', 'Pasa, fruta cocida, licorosa', r'\b(jammy|jam|stew\w*|soupy|baked|overripe|over-ripe|raisin\w*|prune\w*|pruny|cooked)\b'),
  ('herbaceo', 'Verde / herbáceo', 'Pimiento verde, tallo, hoja', r'\b(green pepper|bell pepper|vegetal|stemmy|stalky|weedy|herbaceous|herbal|green|under-?ripe|unripe|tomato\w*|rhubarb)\b'),
  ('defecto', 'Reducido / defecto', 'Huevo, azufre, humedad, vinagre', r'\b(reduct\w*|sulfur\w*|sulphur\w*|rubber\w*|band-?aid|barnyard|brett\w*|musty|volatile|vinegar\w*|nail polish|acetone|corked|funky)'),
 ]),
 ('boca', 'Boca', 'Lo que sientes al probar', [
  ('acidez_fresca', 'Acidez fresca', 'Saliva al probar, vino vivo', r'\b(fresh acidity|bright acidity|lively|vibrant|crisp\w*|juicy acidity|zesty|freshness|refreshing)'),
  ('acida', 'Ácida / agria', 'Acidez punzante, agria', r'\b(tart|sour\w*|tangy|sharp|acidic|scouring)\b'),
  ('cuerpo_completo', 'Cuerpo completo', 'Denso, concentrado, con peso', r'\b(full-?bodied|full body|dense|concentrat\w*|weighty|powerful|hefty)'),
  ('cuerpo_ligero', 'Cuerpo ligero / diluido', 'Aguado, flaco, hueco', r'\b(light-?bodied|thin|lean|dilute\w*|watery|weak|hollow)\b'),
  ('intenso', 'Sabor intenso', 'Expresivo, sabores marcados', r'\b(intens\w*|expressive|bold|explosive|vivid|flavorful|deep|heady)\b'),
  ('alcoholico', 'Alcohólico / caliente', 'Quema al final', r'\b(hot|alcoholic|heat|burn\w*)\b'),
  ('confitado', 'Dulzón / confitado', 'Caramelo, almíbar', r'\b(candied|confected|sugary|cloying|syrupy)'),
 ]),
 ('textura', 'Taninos y textura', 'Cómo se siente en la boca', [
  ('sedoso', 'Sedoso', 'Pasa como seda, sin raspar', r'\bsilk\w*'),
  ('aterciopelado', 'Aterciopelado', 'Suave pero con cuerpo', r'\bvelvet\w*'),
  ('taninos_finos', 'Taninos finos', 'Pulidos, de grano fino, maduros', r'\b(fine-?grained|fine tannins?|polished|refined tannins?|ripe tannins?|integrated tannins?)'),
  ('redondo', 'Suave / redondo', 'Amable, sin aristas', r'\b(soft|smooth\w*|supple|round\w*|plush|lush|creamy)'),
  ('taninos_firmes', 'Taninos firmes', 'Estructura, agarre', r'\b(firm\w*|structur\w*|grip\w*|muscular|tannic)'),
  ('asperos', 'Ásperos / secantes', 'Raspan, secan la boca, amargos', r'\b(harsh|rough|coarse|abrasive|astringen\w*|grabby|gritty|drying|rustic|bitter\w*|scratchy|green tannins?)'),
 ]),
 ('final', 'Final', 'Cuánto dura el sabor al tragar', [
  ('final_largo', 'Final largo', 'El sabor sigue varios segundos', r'\b(long(?:,)? (?:\w+ )?finish|finish is long|linger\w*|persist\w*|lengthy|long-lasting)'),
  ('final_corto', 'Final corto', 'Desaparece enseguida', r'\b(short(?:,)? (?:\w+ )?finish|finish is short|quick(?:,)? (?:\w+ )?finish|brief|abrupt\w*|fades quickly|falls off|drops off)'),
 ]),
 ('conclusion', 'Conclusión', 'Tu juicio de catador (BLIC del WSET)', [
  ('equilibrado', 'Equilibrado', 'Acidez, tanino, alcohol y fruta en armonía', r'\b(balanc\w*|harmon\w*|seamless|integrated)'),
  ('complejo', 'Complejo', 'Muchas capas que cambian en la copa', r'\b(complex\w*|layer\w*|nuanc\w*|multi-?dimensional|depth)'),
  ('elegante', 'Elegante', 'Fino, preciso, con gracia', r'\b(elegan\w*|finesse|refined|graceful|poise\w*|sophisticat\w*|fine)\b'),
  ('guarda', 'Potencial de guarda', 'Mejorará con años en botella', r'\b(cellar\w*|age-?worthy|ageable|will age|to age|for aging|age well|(?:drink|best)(?: now)?(?: through| from| after| until)? 20\d\d|needs? (?:time|years)|hold (?:for|until))'),
  ('simple', 'Simple / plano', 'Una sola nota, sin interés', r'\b(simple|dull|flat|neutral|one-dimensional|lacks?|lacking|uninspir\w*|ordinary|generic|standard|basic|regular|muddled|forced)\b'),
 ]),
]
NEG = re.compile(r"\b(not|no|n't|lacks?|lacking|without|missing|short on|little)\W+(?:\w+\W+){0,2}$")
POSITIVOS_NEGABLES = {'equilibrado', 'complejo', 'elegante', 'guarda', 'final_largo', 'intenso', 'acidez_fresca', 'taninos_finos', 'sedoso', 'mineral', 'floral'}

def presente(texto, pat, negable):
    for m in re.finditer(pat, texto):
        if negable and NEG.search(texto[max(0, m.start() - 30):m.start()]):
            continue
        return 1
    return 0

DESC = [(s[0], *x) for s in SECCIONES for x in s[3]]
X = pd.DataFrame({i: [presente(t, p, i in POSITIVOS_NEGABLES) for t in w.desc] for _, i, _, _, p in DESC}, index=w.index)
for v, c in VAR.items():
    if c != 'CS': X['var_' + c] = (w.variety == v).astype(int).values  # Cabernet es la referencia
X['argentina'] = ar.astype(int)
cols = list(X.columns)

cv = StratifiedKFold(5, shuffle=True, random_state=42)
def cvp(C, wa):
    p = np.zeros(len(y)); sw = np.where(ar, wa, 1.0)
    for tr, te in cv.split(X, y + 2 * ar):  # estratifica por premium y país
        p[te] = LogisticRegression(max_iter=5000, C=C).fit(X.iloc[tr], y[tr], sample_weight=sw[tr]).predict_proba(X.iloc[te])[:, 1]
    return p
best = None
for C in [0.3, 1]:
    for wa in [1, 3, 6]:
        p = cvp(C, wa); ll = log_loss(y[ar], p[ar])
        print(f'C={C} pesoAR={wa}: logloss AR={ll:.4f} AUC AR={roc_auc_score(y[ar], p[ar]):.3f} AUC mundo={roc_auc_score(y, p):.3f}')
        if best is None or ll < best[2]: best = (C, wa, ll, p)
C, WA, _, p = best
m = {
 'auc_mundo': roc_auc_score(y, p), 'auc_argentina': roc_auc_score(y[ar], p[ar]),
 'brier_argentina': brier_score_loss(y[ar], p[ar]), 'tasa_base_argentina': y[ar].mean(), 'tasa_base_mundo': y.mean(), 'peso_argentina': WA,
}
CONCL = ['equilibrado', 'complejo', 'elegante', 'guarda', 'simple']
q = np.zeros(len(y)); keep = [c for c in cols if c not in CONCL]
for tr, te in cv.split(X, y + 2 * ar):
    q[te] = LogisticRegression(max_iter=5000, C=C).fit(X.iloc[tr][keep], y[tr], sample_weight=np.where(ar, WA, 1.0)[tr]).predict_proba(X.iloc[te][keep])[:, 1]
m['auc_argentina_solo_percepcion'] = roc_auc_score(y[ar], q[ar])  # sin el juicio final del catador
print(f"C elegido {C}, peso AR {WA}. AUC mundo {m['auc_mundo']:.3f} | AUC AR {m['auc_argentina']:.3f} | Brier AR {m['brier_argentina']:.3f} | solo percepción {m['auc_argentina_solo_percepcion']:.3f} (base {m['tasa_base_argentina']*(1-m['tasa_base_argentina']):.3f})")

# Calibración en Argentina por bandas de probabilidad
bandas = [0, .2, .4, .6, 1.01]
cal = []
for a, b in zip(bandas, bandas[1:]):
    k = ar & (p >= a) & (p < b)
    cal.append({'desde': a, 'hasta': min(b, 1), 'n': int(k.sum()), 'premium_real': float(y[k].mean()) if k.sum() else None, 'p_media': float(p[k].mean()) if k.sum() else None})
    print(f'  AR p∈[{a:.1f},{b:.1f}): n={k.sum():4d}  real={y[k].mean() if k.sum() else float("nan"):.2f}  predicho={p[k].mean() if k.sum() else float("nan"):.2f}')

# Puntaje estimado (ridge sobre las mismas variables)
pts = cross_val_predict(Ridge(alpha=3.0), X, w.points.values, cv=KFold(5, shuffle=True, random_state=42))
m['mae_puntos_argentina'] = mean_absolute_error(w.points.values[ar], pts[ar])
print(f"Puntos: MAE AR {m['mae_puntos_argentina']:.2f} (desv. estándar {w.points[ar].std():.2f})")

lr = LogisticRegression(max_iter=5000, C=C).fit(X, y, sample_weight=np.where(ar, WA, 1.0))
rg = Ridge(alpha=3.0).fit(X, w.points.values)
co = dict(zip(cols, lr.coef_[0])); cp = dict(zip(cols, rg.coef_))
freq_ar = X[ar].mean()

secciones = []
for sid, titulo, ayuda, items in SECCIONES:
    secciones.append({'id': sid, 'titulo': titulo, 'ayuda': ayuda, 'descriptores': [
        {'id': i, 'etiqueta': e, 'ayuda': h, 'peso': round(float(co[i]), 4), 'puntos': round(float(cp[i]), 3),
         'frecuencia_ar': round(float(freq_ar[i]), 3)} for i, e, h, _ in items]})

nombres = {c: v for v, c in VAR.items()}
json.dump({
 'version': '2026-12-01',
 'objetivo': 'Probabilidad de que un crítico califique el vino con 90 puntos o más (premium), según la ficha de cata.',
 'fuente': {'datos': 'Wine Enthusiast, winemag-data-130k-v2 (Kaggle)', 'licencia': 'CC BY-NC-SA 4.0',
            'n': int(len(w)), 'n_argentina': int(ar.sum()), 'variedades': {c: int((w.variety == v).sum()) for v, c in VAR.items()},
            'estructura': 'WSET Level 3 Systematic Approach to Tasting Wine (nariz, boca, final, calidad BLIC)'},
 'metricas': {k: round(float(v), 3) for k, v in m.items()},
 'calibracion_argentina': cal,
 'intercepto': round(float(lr.intercept_[0] + co['argentina']), 4),
 'puntos_base': round(float(rg.intercept_ + cp['argentina']), 3),
 'variedades': {c: {'nombre': nombres[c], 'peso': round(float(co.get('var_' + c, 0)), 4), 'puntos': round(float(cp.get('var_' + c, 0)), 3)} for c in VAR.values()},
 'bandas': [{'desde': 0.6, 'nivel': 'Premium probable'}, {'desde': 0.35, 'nivel': 'En el límite'}, {'desde': 0, 'nivel': 'No premium'}],
 'secciones': secciones,
}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

s = pd.Series(co).drop(['argentina']).sort_values()
print('\nNegativos:', s.head(8).round(2).to_dict())
print('Positivos:', s.tail(10).round(2).to_dict())
print('Frecuencia AR mínima:', freq_ar.drop([c for c in cols if c.startswith('var_') or c == 'argentina']).sort_values().head(6).round(3).to_dict())
