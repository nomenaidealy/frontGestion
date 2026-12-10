<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { consultationsApi, PROFILS } from '@/api/appro/consultations'
import { fournisseursApi } from '@/api/appro/referentiels'
import { qte } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const { a, peut, currentUser } = useAuth()
const toast = useToast()
const peutEcrire = peut('appro.consultations.gerer')
const peutEscaladerDg = a('Acheteur', 'ResponsableAppro', 'Finance', 'DG')
// Lever l'escalade : DG seul, avec motif, avant la mise en attente DG (RG-CON-10)
const estDg = a('DG')
const levee = ref(null) // { motif, erreur, envoi }

const c = ref(null)
const erreur = ref('')
const classement = ref(null) // réponse du comparateur
const poids = reactive({ profil: 'EQUILIBRE', wPrix: 40, wDelai: 30, wPaiement: 15, wQualite: 15 })
const sommePoids = computed(() => [poids.wPrix, poids.wDelai, poids.wPaiement, poids.wQualite].reduce((s, x) => s + (Number(x) || 0), 0))
const modifiable = computed(() => c.value && ['OUVERTE', 'COMPAREE'].includes(c.value.etat) && peutEcrire)
// Workflow P3 renvoyé par le back : actions possibles pour l'utilisateur connecté
// « Exiger arbitrage DG » reste possible mais n'est pas une action attendue : on ne l'annonce pas comme telle.
const actionAttendue = computed(() => Object.entries(c.value?.workflow?.actions || {}).some(([k, v]) => v && k !== 'peutEscaladerDg'))
const peutArbitrer = computed(() => !!c.value?.workflow?.actions?.peutArbitrer)
const estRespAppro = a('ResponsableAppro')
// Séparation des tâches (RG-DRT-A02 n°4-5) : le Resp. Appro acheteur ou demandeur ne peut pas arbitrer.
// Affiché dès l'ouverture, pour qu'il sache d'avance que l'arbitrage reviendra à un autre Resp. Appro ou au DG.
const conflitArbitrage = computed(() => {
  const w = c.value?.workflow
  if (!w?.autoActe || !estRespAppro || !['OUVERTE', 'COMPAREE', 'EN_ATTENTE_FINANCE'].includes(c.value?.etat)) return null
  const estAcheteur = c.value?.idAcheteur != null && c.value?.idAcheteur === currentUser.value?.id
  if (estAcheteur && w.autoDemande) return "l'acheteur et le demandeur"
  return estAcheteur ? "l'acheteur" : 'le demandeur'
})
const attenteRespAppro = computed(() => c.value?.etat === 'EN_ATTENTE_FINANCE' && !!c.value?.workflow?.avisCourant)

// Saisie d'une pro-forma
const saisie = ref(null)
const fichier = ref(null)
const fournisseurs = ref([])
const erreurSaisie = ref('')
const totalSaisie = computed(() => saisie.value
  ? saisie.value.lignes.reduce((s, l) => s + (Number(l.prixUnitaireHt) || 0) * Number(l.quantite), 0) + (Number(saisie.value.fraisAnnexes) || 0)
  : 0)

async function charger() {
  try {
    c.value = await consultationsApi.lire(props.id)
    const profil = Object.entries(PROFILS).find(([, p]) => p.poids.join() === [c.value.wPrix, c.value.wDelai, c.value.wPaiement, c.value.wQualite].map(Number).join())
    Object.assign(poids, { profil: profil ? profil[0] : 'PERSONNALISE', wPrix: Number(c.value.wPrix), wDelai: Number(c.value.wDelai), wPaiement: Number(c.value.wPaiement), wQualite: Number(c.value.wQualite) })
    erreur.value = ''
  } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)

function choisirProfil() {
  const p = PROFILS[poids.profil]
  if (p) [poids.wPrix, poids.wDelai, poids.wPaiement, poids.wQualite] = p.poids
}

// Classement affiché : dernier calcul, sinon scores mémorisés sur les pro-formas
const lignesClassement = computed(() => {
  if (classement.value) return classement.value.classement
  const notees = (c.value?.proformas || []).filter((p) => p.scoreGlobal !== null)
  return [...notees].sort((x, y) => Number(y.scoreGlobal) - Number(x.scoreGlobal)
    || Number(x.montantTotalHt) - Number(y.montantTotalHt)
    || Number(x.delaiLivraison) - Number(y.delaiLivraison)
    || Number(y.noteQualite) - Number(x.noteQualite))
    .map((p, i) => ({ idProforma: p.id, fournisseur: p.fournisseur, coutGlobalHt: Number(p.montantTotalHt), delaiLivraison: p.delaiLivraison,
      delaiPaiement: p.delaiPaiement, noteQualite: p.noteQualite, scoreGlobal: p.scoreGlobal, rang: i + 1, recommandee: i === 0, avantagesInconvenients: p.avantagesInconvenients }))
})

async function comparer() {
  try {
    const corps = poids.profil === 'PERSONNALISE'
      ? { wPrix: poids.wPrix, wDelai: poids.wDelai, wPaiement: poids.wPaiement, wQualite: poids.wQualite }
      : { profil: poids.profil }
    classement.value = await consultationsApi.comparer(c.value.id, corps)
    toast.ok('Comparaison calculée')
    await charger()
  } catch (e) { toast.erreur(e) }
}

async function ouvrirSaisie() {
  erreurSaisie.value = ''
  fichier.value = null
  saisie.value = {
    idTiers: null, refDevis: '', dateDevis: '', dateValidite: '', delaiLivraison: null, delaiPaiement: null, fraisAnnexes: 0,
    noteQualite: null, motifNoteQualite: '',
    lignes: c.value.lignes.map((l) => ({ idConsultationLigne: l.id, article: l.articleLibelle, unite: l.uniteLibelle, quantite: l.quantite, prixUnitaireHt: null, tauxTva: Number(l.tauxTvaDefaut) })),
  }
  if (!fournisseurs.value.length) {
    try { fournisseurs.value = await fournisseursApi.lister({ statut: 'ACTIF' }) } catch (e) { erreurSaisie.value = e.message }
  }
}
function choisirFournisseur() {
  const t = fournisseurs.value.find((x) => x.id === saisie.value.idTiers)
  if (t) { saisie.value.delaiPaiement = t.delaiPaiement; saisie.value.noteQualite = Number(t.noteQualite) }
}
const noteModifiee = computed(() => {
  const t = fournisseurs.value.find((x) => x.id === saisie.value?.idTiers)
  return t && Number(t.noteQualite) !== Number(saisie.value.noteQualite)
})

async function enregistrerProforma() {
  erreurSaisie.value = ''
  const { lignes, ...entete } = saisie.value
  const corps = {
    ...entete,
    dateDevis: entete.dateDevis || null, dateValidite: entete.dateValidite || null, motifNoteQualite: entete.motifNoteQualite || null,
    lignes: lignes.map((l) => ({ idConsultationLigne: l.idConsultationLigne, prixUnitaireHt: l.prixUnitaireHt, tauxTva: l.tauxTva })),
  }
  try {
    await consultationsApi.ajouterProforma(c.value.id, corps, fichier.value)
    toast.ok('Pro-forma enregistrée')
    saisie.value = null
    classement.value = null
    charger()
  } catch (e) { erreurSaisie.value = e.message }
}

async function supprimerProforma(p) {
  if (!confirm(`Supprimer la pro-forma de ${p.fournisseur} ?`)) return
  try {
    await consultationsApi.supprimerProforma(c.value.id, p.id)
    classement.value = null
    charger()
  } catch (e) { toast.erreur(e) }
}

async function exigerArbitrageDg() {
  try {
    c.value = await consultationsApi.definirArbitrageDg(c.value.id, true)
    toast.ok('Arbitrage DG exigé pour cette consultation')
  } catch (e) { toast.erreur(e) }
}

async function leverArbitrageDg() {
  if (!levee.value.motif.trim()) { levee.value.erreur = 'Le motif est obligatoire.'; return }
  levee.value.envoi = true
  try {
    c.value = await consultationsApi.definirArbitrageDg(c.value.id, false, levee.value.motif.trim())
    toast.ok('Arbitrage DG revenu au seuil standard')
    levee.value = null
  } catch (e) {
    levee.value.erreur = e.message
    levee.value.envoi = false
  }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!c" />
  <template v-else>
    <PageHeader :titre="`Consultation ${c.reference}`" retour="/appro/consultations" retour-libelle="Consultations">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <span v-if="attenteRespAppro" class="status wait">En attente d'arbitrage Resp. Appro</span>
          <Statut v-else type="consultation" :valeur="c.etat" />
          {{ c.objet }} — {{ c.uniteImputation }}, exercice {{ c.exercice }} · {{ c.mode === 'GLOBAL' ? 'Global' : 'Allotissement' }} · ouverte par {{ c.acheteur }} le {{ dateFr(c.dateCreation) }}
        </p>
      </template>
      <button v-if="!c.exigerArbitrageDg && peutEscaladerDg && ['OUVERTE', 'COMPAREE', 'EN_ATTENTE_FINANCE'].includes(c.etat)" type="button" class="btn btn-light" @click="exigerArbitrageDg">
        Exiger arbitrage DG
      </button>
      <button v-if="c.exigerArbitrageDg && estDg && ['OUVERTE', 'COMPAREE', 'EN_ATTENTE_FINANCE'].includes(c.etat)" type="button" class="btn btn-light" @click="levee = { motif: '', erreur: '', envoi: false }">
        Lever l'arbitrage DG
      </button>
      <RouterLink :to="`/appro/consultations/${c.id}/comparateur`" class="btn" :class="actionAttendue && !peutArbitrer ? 'btn-primary' : 'btn-light'"><Icon name="scale" /> Comparateur</RouterLink>
      <RouterLink v-if="peutArbitrer" :to="`/appro/consultations/${c.id}/comparateur?arbitrer=1`" class="btn btn-primary"><Icon name="check" /> Arbitrer</RouterLink>
      <button v-if="modifiable" type="button" class="btn btn-primary" @click="ouvrirSaisie"><Icon name="plus" /> Saisir une pro-forma</button>
    </PageHeader>

    <div v-if="peutArbitrer" class="alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2">
      <span><b>L'arbitrage vous revient :</b> l'avis Finance est émis, choisissez l'offre retenue (ou renvoyez / rejetez la consultation).</span>
      <RouterLink :to="`/appro/consultations/${c.id}/comparateur?arbitrer=1`" class="btn btn-sm btn-primary"><Icon name="check" /> Arbitrer</RouterLink>
    </div>
    <div v-else-if="actionAttendue" class="alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2">
      <span>Une action vous attend sur cette consultation (dérogation, transmission Finance ou avis).</span>
      <RouterLink :to="`/appro/consultations/${c.id}/comparateur`" class="btn btn-sm btn-primary">Ouvrir le comparateur</RouterLink>
    </div>
    <div v-if="conflitArbitrage" class="alert alert-light small py-2">
      Vous êtes {{ conflitArbitrage }} : l'arbitrage revient à un autre Responsable Appro ou au DG.
    </div>

    <div v-if="c.exigerArbitrageDg" class="alert alert-info">
      <b>Arbitrage DG obligatoire (objet de l'achat) :</b> cette consultation devra être arbitrée par la Direction générale quel que soit son montant (RG-CON-10).
    </div>
    <div v-else-if="c.seuilArbitrageDgAr" class="alert alert-light small py-2">
      Arbitrage délégué au Responsable Appro jusqu'à <b>{{ ariary(c.seuilArbitrageDgAr) }} HT</b> (hors avis défavorable, dérogation lourde ou conflit d'intérêt) ; au-delà, arbitrage DG obligatoire.
    </div>

    <div v-if="c.proformas.length < c.minProformasRequis" class="alert alert-warning">
      {{ c.proformas.length }} pro-forma(s) sur les {{ c.minProformasRequis }} requises pour ce montant : une dérogation motivée sera nécessaire si vous ne pouvez pas en obtenir plus.
    </div>

    <section class="panel">
      <div class="panel-head"><h2>Lignes consultées</h2></div>
      <table class="table">
        <thead><tr><th>Article</th><th class="num">Quantité</th><th class="num">TVA par défaut</th></tr></thead>
        <tbody>
          <tr v-for="l in c.lignes" :key="l.id">
            <td><span class="cell-main">{{ l.articleLibelle }}</span><span class="cell-sub">{{ l.articleSku }}</span></td>
            <td class="num">{{ qte(l.quantite) }} {{ l.uniteLibelle }}</td>
            <td class="num">{{ l.tauxTvaDefaut }} %</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="panel" style="margin-top:18px">
      <div class="panel-head"><div><h2>Pro-formas reçues</h2><p>Le coût global comprend les frais annexes.</p></div></div>
      <Vide v-if="!c.proformas.length" titre="Aucune pro-forma" texte="Saisissez les devis reçus des fournisseurs consultés." />
      <div v-else class="table-responsive">
        <table class="table">
          <thead><tr><th>Fournisseur</th><th>Devis</th><th class="num">Coût global HT</th><th class="num">dont frais</th><th class="num">Livraison</th><th class="num">Paiement</th><th class="num">Qualité</th><th></th></tr></thead>
          <tbody>
            <tr v-for="p in c.proformas" :key="p.id">
              <td><span class="cell-main">{{ p.fournisseur }}</span><span class="cell-sub">{{ p.fournisseurCode }}</span></td>
              <td>
                {{ p.refDevis || '—' }}<span class="cell-sub">valable jusqu'au {{ dateFr(p.dateValidite) }}</span>
                <a v-if="p.documentUrl" :href="p.documentUrl" target="_blank" rel="noopener" class="small"><Icon name="file" style="width:14px;height:14px;vertical-align:-2px" /> {{ p.documentNom || 'Pièce jointe' }}</a>
              </td>
              <td class="num">{{ ariary(p.montantTotalHt) }}</td>
              <td class="num">{{ ariary(p.fraisAnnexes) }}</td>
              <td class="num">{{ p.delaiLivraison }} j</td>
              <td class="num">{{ p.delaiPaiement }} j</td>
              <td class="num">{{ p.noteQualite }} / 20<span v-if="p.motifNoteQualite" class="cell-sub" :title="p.motifNoteQualite">note ajustée</span></td>
              <td class="right"><button v-if="modifiable" type="button" class="btn btn-sm btn-light" title="Supprimer" @click="supprimerProforma(p)"><Icon name="trash" /></button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel" style="margin-top:18px">
      <div class="panel-head"><div><h2>Comparateur</h2><p>Score sur 100 : prix et délai de livraison (plus bas = mieux), délai de paiement (plus long = mieux), note qualité.</p></div></div>
      <div class="panel-body">
        <div class="d-flex flex-wrap gap-1 align-items-end">
          <div>
            <label class="form-label" for="prof">Profil</label>
            <select id="prof" v-model="poids.profil" class="form-select form-select-sm" :disabled="!modifiable" @change="choisirProfil">
              <option v-for="(p, k) in PROFILS" :key="k" :value="k">{{ p.libelle }}</option>
              <option value="PERSONNALISE">Personnalisé</option>
            </select>
          </div>
          <div v-for="[k, l] in [['wPrix', 'Prix'], ['wDelai', 'Délai'], ['wPaiement', 'Paiement'], ['wQualite', 'Qualité']]" :key="k" style="width:96px">
            <label class="form-label" :for="k">{{ l }}</label>
            <input :id="k" v-model.number="poids[k]" type="number" min="0" max="100" step="1" class="form-control form-control-sm"
                   :disabled="!modifiable || poids.profil !== 'PERSONNALISE'">
          </div>
          <button v-if="modifiable" type="button" class="btn btn-sm btn-primary" :disabled="!c.proformas.length || sommePoids !== 100" @click="comparer"><Icon name="scale" /> Comparer</button>
          <span v-if="sommePoids !== 100" class="small text-warning">La somme des poids doit faire 100 (actuellement {{ sommePoids }}).</span>
        </div>
      </div>
      <div v-if="lignesClassement.length" class="table-responsive">
        <table class="table">
          <thead><tr><th>Rang</th><th>Fournisseur</th><th class="num">Coût global HT</th><th class="num">Livraison</th><th class="num">Paiement</th><th class="num">Qualité</th><th class="num">Score</th><th>Points forts / faibles</th></tr></thead>
          <tbody>
            <tr v-for="r in lignesClassement" :key="r.idProforma" :class="{ 'table-primary': r.recommandee }">
              <td>{{ r.rang }}<span v-if="r.recommandee" class="status ok ms-1">Recommandée</span></td>
              <td>{{ r.fournisseur }}</td>
              <td class="num">{{ ariary(r.coutGlobalHt) }}</td>
              <td class="num">{{ r.delaiLivraison }} j</td>
              <td class="num">{{ r.delaiPaiement }} j</td>
              <td class="num">{{ r.noteQualite }}</td>
              <td class="num"><b>{{ Number(r.scoreGlobal).toLocaleString('fr-FR', { minimumFractionDigits: 2 }) }}</b></td>
              <td class="small">{{ r.avantagesInconvenients }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="classement?.alerteNombreProformas" class="panel-body"><div class="alert alert-warning mb-0">Nombre de pro-formas inférieur au minimum requis ({{ classement.minProformasRequis }}).</div></div>
    </section>

    <section v-if="c.historique?.length" class="panel" style="margin-top:18px">
      <div class="panel-head"><h2>Historique</h2></div>
      <div class="panel-body">
        <ul class="timeline">
          <li v-for="h in c.historique" :key="h.id">
            <div class="tl-head"><Statut v-if="h.etatAvant" type="consultation" :valeur="h.etatAvant" /> → <Statut type="consultation" :valeur="h.etatApres" /></div>
            <div class="tl-meta">{{ dateHeure(h.dateAction) }}<template v-if="h.mentionDelegation"> · {{ h.mentionDelegation }}</template></div>
            <div v-if="h.commentaire" class="tl-body">{{ h.commentaire }}</div>
          </li>
        </ul>
      </div>
    </section>

    <Modal v-if="saisie" titre="Saisir une pro-forma" large @fermer="saisie = null">
      <div v-if="erreurSaisie" class="alert alert-danger">{{ erreurSaisie }}</div>
      <div class="form-grid">
        <div class="full">
          <label class="form-label" for="f">Fournisseur</label>
          <select id="f" v-model="saisie.idTiers" class="form-select" @change="choisirFournisseur">
            <option :value="null" disabled>Choisir…</option>
            <option v-for="t in fournisseurs" :key="t.id" :value="t.id">{{ t.raisonSociale }} ({{ t.code }})</option>
          </select>
        </div>
        <div><label class="form-label" for="rd">Référence du devis</label><input id="rd" v-model="saisie.refDevis" class="form-control"></div>
        <div><label class="form-label" for="dd">Date du devis</label><input id="dd" v-model="saisie.dateDevis" type="date" class="form-control"></div>
        <div><label class="form-label" for="dv">Valable jusqu'au</label><input id="dv" v-model="saisie.dateValidite" type="date" class="form-control"></div>
        <div><label class="form-label" for="dl">Délai de livraison (jours)</label><input id="dl" v-model.number="saisie.delaiLivraison" type="number" min="0" class="form-control"></div>
        <div><label class="form-label" for="dp">Délai de paiement (jours)</label><input id="dp" v-model.number="saisie.delaiPaiement" type="number" min="0" class="form-control"></div>
        <div><label class="form-label" for="fa">Frais annexes HT (Ar)</label><input id="fa" v-model.number="saisie.fraisAnnexes" type="number" min="0" step="any" class="form-control"></div>
        <div><label class="form-label" for="nq">Note qualité (/20)</label><input id="nq" v-model.number="saisie.noteQualite" type="number" min="0" max="20" step="0.5" class="form-control"></div>
        <div v-if="noteModifiee"><label class="form-label" for="mn">Motif de l'ajustement de note</label><input id="mn" v-model="saisie.motifNoteQualite" class="form-control"></div>
        <div class="full"><label class="form-label" for="pj">Devis scanné (PDF, facultatif)</label><input id="pj" type="file" accept="application/pdf,image/*" class="form-control" @change="(e) => (fichier = e.target.files[0] || null)"></div>
      </div>
      <div class="form-section">
        <h3>Prix par ligne</h3>
        <table class="table table-sm">
          <thead><tr><th>Article</th><th class="num">Quantité</th><th>PU HT (Ar)</th><th>TVA (%)</th></tr></thead>
          <tbody>
            <tr v-for="l in saisie.lignes" :key="l.idConsultationLigne">
              <td>{{ l.article }}</td>
              <td class="num">{{ qte(l.quantite) }} {{ l.unite }}</td>
              <td><input v-model.number="l.prixUnitaireHt" type="number" min="0" step="any" class="form-control form-control-sm" :aria-label="`Prix ${l.article}`"></td>
              <td style="width:90px"><input v-model.number="l.tauxTva" type="number" min="0" max="100" step="0.01" class="form-control form-control-sm" :aria-label="`TVA ${l.article}`"></td>
            </tr>
          </tbody>
        </table>
        <p class="small mb-0">Coût global HT : <b>{{ ariary(totalSaisie) }}</b></p>
      </div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="saisie = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="!saisie.idTiers" @click="enregistrerProforma">Enregistrer</button>
      </template>
    </Modal>

    <Modal v-if="levee" titre="Lever l'arbitrage DG" @fermer="levee = null">
      <p class="small">La consultation reviendra au seuil standard : le Responsable Appro pourra l'arbitrer s'il est sous {{ ariary(c.seuilArbitrageDgAr) }} HT. Impossible si un article relève d'une catégorie ou famille sensible.</p>
      <label class="form-label" for="lev-motif">Motif (obligatoire)</label>
      <textarea id="lev-motif" v-model="levee.motif" rows="3" class="form-control" :class="{ 'is-invalid': levee.erreur }"></textarea>
      <div class="invalid-feedback">{{ levee.erreur }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="levee = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="levee.envoi" @click="leverArbitrageDg">Lever l'arbitrage DG</button>
      </template>
    </Modal>
  </template>
</template>
