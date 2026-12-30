'use strict';
// Slová pre Čmáranicu a návrhy pre Obesenca. Nová kategória = nový objekt.
const w = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const CATEGORIES = [
  { id: 'zvierata', name: 'Zvieratá', words: w('ježko, medveď, bocian, netopier, chobotnica, žirafa, slimák, korytnačka, tučniak, plameniak, krokodíl, veverička, krtko, sova, kohút, ťava, pavúk, mravec, delfín, žralok, somár, škrečok, leňochod, komár, dážďovka, jeleň, papagáj, klokan, lastovička, húsenica') },
  { id: 'jedlo', name: 'Jedlo a pitie', words: w('bryndzové halušky, pirohy, kapustnica, rezeň, klobása, langoš, zmrzlina, palacinka, cibuľa, melón, špagety, torta, hranolky, ananás, syr, praženica, čerešňa, huba, kukurica, horčica, kofola, káva so šľahačkou, šiška, vianočka, žuvačka, polievka, zemiakový šalát, parenica, varené víno, chren') },
  { id: 'veci', name: 'Veci', words: w('dáždnik, vysávač, nožnice, žehlička, kľúč, okuliare, rebrík, hodiny, kufor, zubná kefka, sviečka, teplomer, kotúčová píla, lampa, vankúš, budík, mikrovlnka, hrebeň, kladivo, baterka, metla, gitara, vianočný stromček, prázdninový kufor, detský kočík, záchod, zrkadlo, magnet, padák, slúchadlá') },
  { id: 'miesta', name: 'Miesta a Slovensko', words: w('hrad, Bratislavský hrad, Tatry, most, maják, letisko, kúpalisko, jaskyňa, sopka, pyramída, kostol, stanica, nemocnica, lunapark, vinica, panelák, chata, Dunaj, Kriváň, lanovka, púšť, ostrov, cintorín, parkovisko, benzínka, Košice, salaš, futbalový štadión, knižnica, škola') },
  { id: 'cinnosti', name: 'Čo ľudia robia', words: w('lyžovanie, chrápanie, rybárčenie, svadobný tanec, varenie, kýchanie, telefonovanie, bozk, sťahovanie, holenie, žonglovanie, spievanie v sprche, venčenie psa, umývanie riadu, skok do vody, hranie šachu, opaľovanie, tlieskanie, objatie, zívanie, stanovanie, grilovanie, jazda na koni, maľovanie, čakanie na autobus, zakopnutie, hľadanie kľúčov, ranná rozcvička, šibačka, zaspanie do práce') },
  { id: 'dnes', name: 'Dnešná doba', words: w('selfie, robotický vysávač, elektrická kolobežka, chatbot, podcast, influencer, home office, videohovor, heslo na wifi, vybitý telefón, kuriér, samoobslužná pokladňa, hlasová správa, teplovzdušná fritéza, dron, inteligentné hodinky, streamovanie, matcha, protein, zálohovaná fľaša, dovolenka na splátky, reklama, nekonečná porada, lajk, emoji, elektromobil, umelá inteligencia, zoznamka, digitálny detox, virtuálna realita') },
  { id: 'dospeli', name: 'Pre dospelých', off: true, words: w('podprsenka, kocovina, striptér, nahá pláž, tangáče, erotická masáž, rozlúčka so slobodou, afrodiziakum, kondóm, sauna, nudista, putá, trapas na záchode, opitý strýko, svadobná noc, frajerka na jednu noc, vibrátor, zakázaná láska, kabaret, tetovanie na zadku') },
];

// Porovnanie bez ohľadu na diakritiku, veľkosť písmen, medzery a interpunkciu.
const strip = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const key = (s) => strip(s).replace(/[^\p{L}\p{N}]/gu, '');

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const isClose = (a, b) => b.length > 3 && distance(a, b) <= (b.length > 7 ? 2 : 1);

module.exports = { CATEGORIES, strip, key, isClose };
