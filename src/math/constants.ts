/**
 * Constantes numériques de la couche maths.
 *
 * Échelle : toutes les formes ont un circonrayon 1 et les normales manipulées sont unitaires,
 * donc les grandeurs comparées (coordonnées, distances, résidus de contraintes) sont d'ordre 1.
 * Les erreurs d'arrondi accumulées (jusqu'à 28 rotations de Givens composées en 8D, puis
 * projection ou coupe) restent de l'ordre de 1e-14, très en dessous de EPS.
 */

/**
 * Tolérance absolue de référence, pour des grandeurs d'ordre 1.
 *
 * Utilisations (coupe) :
 * - un demi-espace 3D a·y ≤ c (a unitaire) est satisfait si a·y ≤ c + EPS ;
 * - deux sommets à distance ≤ EPS sont confondus ;
 * - deux plans de normales égales à EPS près sont confondus (on garde le plus contraignant) ;
 * - un sommet est sur un plan si |a·y − c| ≤ 2·EPS ;
 * - une coupe d'étendue ≤ 4·EPS dans une direction est dégénérée (polygone plat, segment, point) ;
 * - un hyperplan dont la normale tournée a une partie 3D de norme < EPS est parallèle à l'espace
 *   de coupe : sa contrainte devient 0 ≤ c (coupe vide si c < −EPS, contrainte ignorée sinon) ;
 * - hypersphère de rayon R : coupe vide si Σw² > R² + EPS.
 *
 * Conséquence : un détail plus petit que EPS (≈ 1e-5 pixel à l'écran) est écrasé. Une coupe
 * exactement tangente à une face, une arête ou un sommet donne cette face, cette arête ou ce
 * sommet (et non le vide) ; le vide commence au-delà de EPS.
 */
export const EPS = 1e-8;

/**
 * Conditionnement de la coupe : un triplet de plans dont les normales unitaires ont un
 * déterminant |det| < DET_EPS est ignoré (plans quasi dépendants). Pour |det| ≥ DET_EPS,
 * l'erreur sur le sommet calculé reste ≲ 1e-15 / DET_EPS = 1e-9, soit 10 fois moins que EPS.
 */
export const DET_EPS = 1e-6;

/**
 * Garde-fou de la perspective : chaque dénominateur d − x_k est minoré par
 * PERSPECTIVE_MIN_DENOM · d. Chaque facteur d / (d − x_k) vaut donc au plus
 * 1 / PERSPECTIVE_MIN_DENOM (= 1000) : les positions restent finies même pour un point situé
 * « derrière l'œil », y compris après les 5 divisions successives du 8D (facteur ≤ 1e15).
 */
export const PERSPECTIVE_MIN_DENOM = 1e-3;
