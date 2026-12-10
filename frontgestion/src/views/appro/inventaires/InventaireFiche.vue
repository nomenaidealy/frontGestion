<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { inventairesApi } from '@/api/appro/inventaires'
import { stocksApi, qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { dateFr, dateHeure, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({ id: { type: [String, Number], required: true } })
const toast = useToast()

const inv = ref(null)
const erreur = ref('')
const envoi = ref(false)
const saisies = ref({}) // idLigne -> quantité comptée saisie (chaîne)
const dialogue = ref(null) // 'valider' | 'annuler'
const texte = ref('')
const erreurDialogue = ref('')
const ajout = ref(null) // { idArticle, idEmplacement, qteComptee, commentaire }
const erreurAjout = ref('')
const options = ref(null)

function appliquer(f) {
  inv.value = f
  saisies.value = Object.fromEntries(f.lignes.map((l) => [l.id, l.qteComptee === null ? '' : String(Number(l.qteComptee))]))
}

async function charger() {
  try {
    appliquer(await inventairesApi.lire(props.id))
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
  }
}
watch(() => props.id, charger)
onMounted(charger)

// Lignes dont la saisie diffère de ce qui est enregistré
const modifiees = computed(() => (inv.value?.lignes || []).filter((l) => {
  const s = saisies.value[l.id]
  const avant = l.qteComptee === null ? '' : String(Number(l.qteComptee))
  return String(s ?? '').trim() !== avant
}))
const depasseSeuil = computed(() => inv.value && Number(inv.value.ecartValeurAbsolu) > Number(inv.value.seuilDg))

async function action(fn, message) {
  envoi.value = true
  try {
    appliquer(await fn())
    toast.ok(message)
    return true
  } catch (e) {
    toast.erreur(e)
    return false
  } finally {
    envoi.value = false
  }
}

const demarrer = () => action(() => inventairesApi.demarrer(inv.value.id), 'Comptage démarré : photo théorique figée')

async function enregistrer() {
  const comptages = modifiees.value.map((l) => {
    const s = String(saisies.value[l.id] ?? '').trim()
    return { idLigne: l.id, qteComptee: s === '' ? null : Number(s.replace(',', '.')) }
  })
  if (comptages.some((c) => c.qteComptee !== null && (Number.isNaN(c.qteComptee) || c.qteComptee < 0))) {
    toast.erreur('Une quantité comptée doit être un nombre positif ou nul.')
    return false
  }
  return action(() => inventairesApi.compter(inv.value.id, comptages), `${comptages.length} comptage(s) enregistré(s)`)
}

async function rapprocher() {
  if (modifiees.value.length && !(await enregistrer())) return
  await action(() => inventairesApi.rapprocher(inv.value.id), 'Écarts calculés')
}

function ouvrir(a) {
  dialogue.value = a
  texte.value = ''
  erreurDialogue.value = ''
}

async function confirmer() {
  if (dialogue.value === 'annuler' && !texte.value.trim()) {
    erreurDialogue.value = 'Le motif est obligatoire.'
    return
  }
  envoi.value = true
  try {
    const id = inv.value.id
    appliquer(dialogue.value === 'valider'
      ? await inventairesApi.valider(id, texte.value.trim() || null)
      : await inventairesApi.annuler(id, texte.value.trim()))
    toast.ok(dialogue.value === 'valider' ? 'Inventaire validé et clôturé : stock ajusté' : 'Inventaire annulé')
    dialogue.value = null
  } catch (e) {
    erreurDialogue.value = e.message
  } finally {
    envoi.value = false
  }
}

async function ouvrirAjout() {
  ajout.value = { idArticle: null, idEmplacement: null, qteComptee: '', commentaire: '' }
  erreurAjout.value = ''
  if (!options.value) {
    try { options.value = await stocksApi.options() } catch (e) { erreurAjout.value = e.message }
  }
}
const emplacementsDepot = computed(() => (options.value?.emplacements || []).filter((e) => e.idDepot === inv.value?.idDepot))

async function confirmerAjout() {
  const a = ajout.value
  if (!a.idArticle || !a.idEmplacement) {
    erreurAjout.value = "Choisissez l'article et l'emplacement."
    return
  }
  envoi.value = true
  try {
    appliquer(await inventairesApi.ajouterLigne(inv.value.id, {
      idArticle: a.idArticle, idEmplacement: a.idEmplacement,
      qteComptee: String(a.qteComptee).trim() === '' ? null : Number(String(a.qteComptee).replace(',', '.')),
      commentaire: a.commentaire.trim() || null,
    }))
    toast.ok('Ligne ajoutée')
    ajout.value = null
  } catch (e) {
    erreurAjout.value = e.message
  } finally {
    envoi.value = false
  }
}

const classeEcart = (v) => (v === null || Number(v) === 0 ? '' : Number(v) < 0 ? 'text-danger' : 'text-success')
const signe = (v) => (Number(v) > 0 ? '+' : '')
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!inv" />
  <template v-else>
    <PageHeader :titre="`Inventaire ${inv.reference}`" retour="/appro/inventaires" retour-libelle="Inventaires">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="inventaire" :valeur="inv.etat" />
          {{ inv.depot }} — {{ inv.perimetre || 'tout le dépôt' }} — ouvert par {{ inv.createur }} le {{ dateFr(inv.dateInventaire) }}
        </p>
      </template>
      <button v-if="inv.actions.peutDemarrer" type="button" class="btn btn-primary" :disabled="envoi" @click="demarrer"><Icon name="clipboard" /> Démarrer le comptage</button>
      <button v-if="inv.actions.peutCompter" type="button" class="btn btn-light" @click="ouvrirAjout"><Icon name="plus" /> Ligne hors photo</button>
      <button v-if="inv.actions.peutCompter" type="button" class="btn btn-light" :disabled="envoi || !modifiees.length" @click="enregistrer"><Icon name="check" /> Enregistrer ({{ modifiees.length }})</button>
      <button v-if="inv.actions.peutRapprocher" type="button" class="btn btn-primary" :disabled="envoi" @click="rapprocher"><Icon name="scale" /> Rapprocher</button>
      <button v-if="inv.actions.peutValider" type="button" class="btn btn-primary" @click="ouvrir('valider')"><Icon name="check" /> Valider et clôturer</button>
      <button v-if="inv.actions.peutAnnuler" type="button" class="btn btn-light" @click="ouvrir('annuler')">Annuler l'inventaire</button>
    </PageHeader>

    <div v-if="inv.etat === 'OUVERT'" class="alert alert-light">Au démarrage du comptage, le stock théorique de chaque article du dépôt est figé et devient la référence des écarts.</div>
    <div v-if="inv.theoriqueMasque" class="alert alert-light">Comptage aveugle : les quantités théoriques seront affichées après le rapprochement.</div>
    <div v-if="inv.nbMouvementsPendantComptage" class="alert alert-warning">
      {{ inv.nbMouvementsPendantComptage }} ligne(s) ont bougé pendant le comptage (sortie, réception…) : vérifiez l'écart avant de valider.
    </div>
    <div v-if="inv.etat === 'EN_VALIDATION'" class="alert alert-warning">
      Écart total de {{ ariary(inv.ecartValeurAbsolu) }}, au-delà du seuil de {{ ariary(inv.seuilDg) }} : la validation du DG (ou de son délégué) est obligatoire.
    </div>
    <div v-else-if="inv.etat === 'RAPPROCHE' && !inv.actions.peutValider" class="alert alert-light">
      En attente de validation par le ResponsableAppro, la Finance ou le DG — l'auteur du comptage ne peut pas valider.
    </div>

    <div class="split">
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><div><h2>Lignes</h2><p>Quantités en unité de base ; écart valeur = écart × CUMP du jour (0 hors emplacement disponible).</p></div></div>
          <Vide v-if="!inv.lignes.length" :titre="inv.etat === 'OUVERT' ? 'Comptage non démarré' : 'Aucune ligne'" :texte="inv.etat === 'OUVERT' ? 'Les lignes apparaissent au démarrage du comptage.' : 'Aucun stock dans ce dépôt.'" />
          <div v-else class="table-responsive">
            <table class="table">
              <thead><tr><th>Article</th><th>Emplacement</th><th class="num">Théorique</th><th class="num">Compté</th><th class="num">Écart</th><th class="num">Écart valeur</th></tr></thead>
              <tbody>
                <tr v-for="l in inv.lignes" :key="l.id">
                  <td>
                    <span class="cell-main">{{ l.article }}</span>
                    <span class="cell-sub">{{ l.sku }}<template v-if="l.commentaire"> · {{ l.commentaire }}</template></span>
                  </td>
                  <td>{{ l.emplacement }}<span v-if="l.typeEmplacement !== 'DISPONIBLE'" class="cell-sub">{{ l.typeEmplacement }}</span></td>
                  <td class="num">{{ inv.theoriqueMasque ? '•••' : `${qte(l.qteTheorique)} ${l.unite}` }}</td>
                  <td class="num" style="width:9rem">
                    <input v-if="inv.actions.peutCompter" v-model="saisies[l.id]" type="text" inputmode="decimal" class="form-control form-control-sm text-end" :aria-label="`Quantité comptée ${l.sku}`">
                    <template v-else>{{ qte(l.qteComptee) }}</template>
                  </td>
                  <td class="num" :class="classeEcart(l.ecartQte)">
                    {{ l.ecartQte === null ? '—' : signe(l.ecartQte) + qte(l.ecartQte) }}
                    <span v-if="l.mouvementPendantComptage" class="status wait" title="Mouvement de stock pendant le comptage">mouvement</span>
                  </td>
                  <td class="num" :class="classeEcart(l.ecartValeur)">{{ l.ecartValeur === null ? '—' : ariary(l.ecartValeur) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="panel-foot" style="justify-content:space-between">
            <span class="small">{{ inv.nbComptees }} / {{ inv.nbLignes }} ligne(s) comptée(s)</span>
            <span class="small">Écart absolu total : <b :class="{ 'text-danger': depasseSeuil }">{{ ariary(inv.ecartValeurAbsolu) }}</b> (seuil DG {{ ariary(inv.seuilDg) }})</span>
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Inventaire</h2></div>
          <div class="panel-body">
            <dl class="facts" style="grid-template-columns:1fr">
              <div><dt>Dépôt</dt><dd>{{ inv.depot }}</dd></div>
              <div><dt>Comptage</dt><dd>{{ inv.comptageAveugle ? 'Aveugle' : 'Théorique visible' }}</dd></div>
              <div><dt>Validation</dt><dd>{{ inv.validationDgRequise ? 'DG (écart au-delà du seuil)' : 'ResponsableAppro, Finance ou DG' }}</dd></div>
              <div v-if="inv.valideur"><dt>Validé par</dt><dd>{{ inv.valideur }} le {{ dateHeure(inv.dateCloture) }}</dd></div>
              <div><dt>Stock ajusté</dt><dd>{{ inv.stockImpacte ? 'Oui (AJUSTEMENT_INVENTAIRE)' : 'Non' }}</dd></div>
              <div v-if="inv.commentaire"><dt>Commentaire</dt><dd>{{ inv.commentaire }}</dd></div>
            </dl>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Historique</h2></div>
          <div class="panel-body">
            <p v-if="!inv.historique.length" class="small muted mb-0">Aucun événement.</p>
            <ul v-else class="timeline">
              <li v-for="h in inv.historique" :key="h.id" :class="{ danger: h.etatApres === 'ANNULE' }">
                <div class="tl-head"><Statut type="inventaire" :valeur="h.etatApres" /></div>
                <div class="tl-meta">{{ dateHeure(h.dateAction) }} · {{ h.auteur }}<template v-if="h.mentionDelegation"> · {{ h.mentionDelegation }}</template></div>
                <div v-if="h.commentaire" class="tl-body">{{ h.commentaire }}</div>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>

    <Modal v-if="dialogue" :titre="dialogue === 'valider' ? 'Valider et clôturer l\'inventaire' : 'Annuler l\'inventaire'" @fermer="dialogue = null">
      <p v-if="dialogue === 'valider'" class="small">
        Les écarts seront passés en <code>AJUSTEMENT_INVENTAIRE</code> (une seule fois) pour un écart absolu de <b>{{ ariary(inv.ecartValeurAbsolu) }}</b>.
      </p>
      <label class="form-label" for="txt">{{ dialogue === 'annuler' ? 'Motif (obligatoire)' : 'Commentaire (facultatif)' }}</label>
      <textarea id="txt" v-model="texte" rows="3" class="form-control" :class="{ 'is-invalid': erreurDialogue }"></textarea>
      <div class="invalid-feedback">{{ erreurDialogue }}</div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="dialogue = null">Fermer</button>
        <button type="button" class="btn" :class="dialogue === 'valider' ? 'btn-primary' : 'btn-danger'" :disabled="envoi" @click="confirmer">Confirmer</button>
      </template>
    </Modal>

    <Modal v-if="ajout" titre="Ligne hors photo" @fermer="ajout = null">
      <p class="small">Article trouvé sur un emplacement du dépôt sans stock théorique : il est ajouté avec un théorique de 0.</p>
      <div v-if="erreurAjout" class="alert alert-danger">{{ erreurAjout }}</div>
      <Chargement v-if="!options && !erreurAjout" />
      <div v-else class="form-grid">
        <div class="full">
          <label class="form-label" for="aj-art">Article</label>
          <select id="aj-art" v-model="ajout.idArticle" class="form-select">
            <option :value="null" disabled>Choisir…</option>
            <option v-for="a in options?.articles || []" :key="a.id" :value="a.id">{{ a.sku }} — {{ a.libelle }}</option>
          </select>
        </div>
        <div>
          <label class="form-label" for="aj-empl">Emplacement</label>
          <select id="aj-empl" v-model="ajout.idEmplacement" class="form-select">
            <option :value="null" disabled>Choisir…</option>
            <option v-for="e in emplacementsDepot" :key="e.id" :value="e.id">{{ e.code }} — {{ e.libelle }}</option>
          </select>
        </div>
        <div>
          <label class="form-label" for="aj-qte">Quantité comptée</label>
          <input id="aj-qte" v-model="ajout.qteComptee" type="text" inputmode="decimal" class="form-control">
        </div>
        <div class="full">
          <label class="form-label" for="aj-com">Commentaire (facultatif)</label>
          <input id="aj-com" v-model="ajout.commentaire" type="text" class="form-control" maxlength="255">
        </div>
      </div>
      <template #pied>
        <button type="button" class="btn btn-light" @click="ajout = null">Annuler</button>
        <button type="button" class="btn btn-primary" :disabled="envoi || !options" @click="confirmerAjout">Ajouter</button>
      </template>
    </Modal>
  </template>
</template>
