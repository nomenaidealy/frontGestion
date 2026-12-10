<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { fournisseursApi } from '@/api/appro/referentiels'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut } = useAuth()
const toast = useToast()
const peutEcrire = peut('appro.fournisseurs.gerer')
const peutVoirRibs = peut('appro.fournisseurs.ribs.consulter')
const peutVoirTarifs = peut('appro.tarifs.consulter')
const peutGererRibs = peut('appro.fournisseurs.ribs.gerer')
const TYPES = { FOURNISSEUR: 'Fournisseur', CLIENT: 'Client', MIXTE: 'Fournisseur et client' }

const filtres = reactive({ q: '', type: '', statut: '' })
const tiers = ref(null)
const erreur = ref('')
const edition = ref(null)
const erreurEdition = ref('')

// Modale RIB Finance (RG-REF-A05)
const modaleRib = ref(null) // { tiers, ribs: null | [], envoi: false }
const formRib = ref(null)   // { id?, banque, agence, titulaire, iban, dateDebut, dateFin, actif }
const erreurRib = ref('')

async function charger() {
  tiers.value = null
  try {
    tiers.value = await fournisseursApi.lister(filtres)
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    tiers.value = []
  }
}
let minuteur
watch(() => [filtres.type, filtres.statut], charger)
watch(() => filtres.q, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(charger)

function ouvrir(t = null) {
  erreurEdition.value = ''
  edition.value = t
    ? { id: t.id, code: t.code, type: t.type, raisonSociale: t.raisonSociale, nif: t.nif, stat: t.stat, adresse: t.adresse, email: t.email,
        telephone: t.telephone, delaiPaiement: t.delaiPaiement, devise: t.devise, noteQualite: t.noteQualite, statut: t.statut }
    : { code: '', type: 'FOURNISSEUR', raisonSociale: '', nif: '', stat: '', adresse: '', email: '', telephone: '', delaiPaiement: 30,
        devise: 'MGA', noteQualite: 12, statut: 'ACTIF' }
}

async function enregistrer() {
  const { id, ...corps } = edition.value
  try {
    const t = id ? await fournisseursApi.modifier(id, corps) : await fournisseursApi.creer(corps)
    toast.ok(id ? `${t.raisonSociale} modifié` : `${t.raisonSociale} créé`)
    edition.value = null
    charger()
  } catch (e) { erreurEdition.value = e.message }
}

async function basculer(t) {
  try {
    await fournisseursApi.changerStatut(t.id, t.statut === 'ACTIF' ? 'INACTIF' : 'ACTIF')
    charger()
  } catch (e) { toast.erreur(e) }
}

function nouveauFormRib(t) {
  return { id: null, banque: '', agence: '', titulaire: t.raisonSociale || '', iban: '', dateDebut: aujourdhui(), dateFin: '', actif: true }
}

async function ouvrirRibs(t) {
  edition.value = null
  erreurRib.value = ''
  modaleRib.value = { tiers: t, ribs: null, envoi: false }
  formRib.value = peutGererRibs ? nouveauFormRib(t) : null
  try {
    modaleRib.value.ribs = await fournisseursApi.ribs(t.id)
  } catch (e) {
    erreurRib.value = e.message
    modaleRib.value.ribs = []
  }
}

function editerRib(r) {
  erreurRib.value = ''
  formRib.value = {
    id: r.id, banque: r.banque, agence: r.agence || '', titulaire: r.titulaire, iban: r.iban,
    dateDebut: r.dateDebut || aujourdhui(), dateFin: r.dateFin || '', actif: r.actif,
  }
}

async function enregistrerRib() {
  if (!modaleRib.value || !formRib.value) return
  erreurRib.value = ''
  modaleRib.value.envoi = true
  const t = modaleRib.value.tiers
  const { id, ...champs } = formRib.value
  const corps = {
    ...champs,
    agence: champs.agence || null,
    dateDebut: champs.dateDebut || null,
    dateFin: champs.dateFin || null,
  }
  try {
    if (id) await fournisseursApi.modifierRib(t.id, id, corps)
    else await fournisseursApi.creerRib(t.id, corps)
    toast.ok(id ? 'RIB mis à jour' : 'RIB enregistré')
    modaleRib.value.ribs = await fournisseursApi.ribs(t.id)
    formRib.value = nouveauFormRib(t)
  } catch (e) {
    erreurRib.value = e.message
  } finally {
    if (modaleRib.value) modaleRib.value.envoi = false
  }
}
</script>

<template>
  <PageHeader titre="Fournisseurs" sous-titre="Tiers consultés et commandés. La note qualité (sur 20) alimente le comparateur des pro-formas.">
    <button v-if="peutEcrire" type="button" class="btn btn-primary" @click="ouvrir()"><Icon name="plus" /> Nouveau fournisseur</button>
  </PageHeader>

  <div class="filters">
    <input v-model="filtres.q" type="search" class="form-control form-control-sm search" placeholder="Code, raison sociale, NIF…" aria-label="Rechercher">
    <select v-model="filtres.type" class="form-select form-select-sm w-auto" aria-label="Type">
      <option value="">Tous types</option>
      <option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="filtres.statut" class="form-select form-select-sm w-auto" aria-label="Statut">
      <option value="">Tous statuts</option><option value="ACTIF">Actifs</option><option value="INACTIF">Inactifs</option>
    </select>
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="tiers === null" />
    <Vide v-else-if="!tiers.length" titre="Aucun fournisseur" texte="Modifiez les filtres ou créez un fournisseur." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Fournisseur</th><th>Contact</th><th>NIF / STAT</th><th class="num">Paiement</th><th class="num">Note qualité</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          <tr v-for="t in tiers" :key="t.id" :class="{ cliquable: peutEcrire }" @click="peutEcrire && ouvrir(t)">
            <td><span class="cell-main">{{ t.raisonSociale }}</span><span class="cell-sub">{{ t.code }} · {{ TYPES[t.type] }}</span></td>
            <td>{{ t.email || '—' }}<span class="cell-sub">{{ t.telephone }}</span></td>
            <td>{{ t.nif || '—' }}<span class="cell-sub">{{ t.stat }}</span></td>
            <td class="num">{{ t.delaiPaiement }} j</td>
            <td class="num">{{ t.noteQualite }} / 20</td>
            <td><Statut type="tiers" :valeur="t.statut" /></td>
            <td class="right nowrap">
              <RouterLink v-if="peutVoirTarifs" :to="{ path: '/appro/tarifs', query: { fournisseur: t.id } }" class="btn btn-sm btn-light me-1" @click.stop>Tarifs</RouterLink>
              <button v-if="peutVoirRibs" type="button" class="btn btn-sm btn-light me-1" @click.stop="ouvrirRibs(t)">RIB</button>
              <button v-if="peutEcrire" type="button" class="btn btn-sm btn-light" @click.stop="basculer(t)">{{ t.statut === 'ACTIF' ? 'Désactiver' : 'Réactiver' }}</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="edition" :titre="edition.id ? edition.raisonSociale : 'Nouveau fournisseur'" large @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <div class="form-grid">
      <div><label class="form-label" for="code">Code</label><input id="code" v-model="edition.code" class="form-control" maxlength="30"></div>
      <div>
        <label class="form-label" for="type">Type</label>
        <select id="type" v-model="edition.type" class="form-select"><option v-for="(l, k) in TYPES" :key="k" :value="k">{{ l }}</option></select>
      </div>
      <div class="full"><label class="form-label" for="rs">Raison sociale</label><input id="rs" v-model="edition.raisonSociale" class="form-control"></div>
      <div><label class="form-label" for="nif">NIF</label><input id="nif" v-model="edition.nif" class="form-control"></div>
      <div><label class="form-label" for="stat">STAT</label><input id="stat" v-model="edition.stat" class="form-control"></div>
      <div class="full"><label class="form-label" for="adr">Adresse</label><input id="adr" v-model="edition.adresse" class="form-control"></div>
      <div><label class="form-label" for="em">E-mail</label><input id="em" v-model="edition.email" type="email" class="form-control"></div>
      <div><label class="form-label" for="tel">Téléphone</label><input id="tel" v-model="edition.telephone" class="form-control"></div>
      <div><label class="form-label" for="dp">Délai de paiement (jours)</label><input id="dp" v-model.number="edition.delaiPaiement" type="number" min="0" class="form-control"></div>
      <div><label class="form-label" for="nq">Note qualité (/20)</label><input id="nq" v-model.number="edition.noteQualite" type="number" min="0" max="20" step="0.5" class="form-control"></div>
    </div>
    <div class="d-flex justify-content-between align-items-center mt-2">
      <p class="small muted mb-0">Les coordonnées bancaires (RIB) sont saisies et modifiées par la Finance uniquement (RG-REF-A05).</p>
      <button v-if="edition.id && peutVoirRibs" type="button" class="btn btn-sm btn-light" @click="ouvrirRibs(edition)">Coordonnées bancaires (RIB)</button>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Fermer</button>
      <button type="button" class="btn btn-primary" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>

  <Modal v-if="modaleRib" :titre="`Coordonnées bancaires — ${modaleRib.tiers.raisonSociale}`" large @fermer="modaleRib = null">
    <div v-if="erreurRib" class="alert alert-danger">{{ erreurRib }}</div>
    <Chargement v-if="modaleRib.ribs === null" />
    <template v-else>
      <Vide v-if="!modaleRib.ribs.length" titre="Aucun RIB enregistré" texte="Ce fournisseur n'a pas encore de coordonnées bancaires." />
      <div v-else class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Banque</th><th>Titulaire</th><th>IBAN / RIB</th><th>Validité</th><th>Statut</th><th v-if="peutGererRibs"></th></tr></thead>
          <tbody>
            <tr v-for="r in modaleRib.ribs" :key="r.id">
              <td><span class="cell-main">{{ r.banque }}</span><span v-if="r.agence" class="cell-sub">{{ r.agence }}</span></td>
              <td>{{ r.titulaire }}</td>
              <td class="nowrap"><code>{{ r.iban }}</code><span v-if="r.ibanMasque" class="cell-sub">Numéro complet réservé à la Finance</span></td>
              <td class="nowrap small">{{ dateFr(r.dateDebut) }} → {{ r.dateFin ? dateFr(r.dateFin) : 'En cours' }}</td>
              <td><span class="status" :class="r.actif ? 'ok' : ''">{{ r.actif ? 'Actif' : 'Clôturé' }}</span></td>
              <td v-if="peutGererRibs" class="right">
                <button type="button" class="btn btn-sm btn-light" @click="editerRib(r)">Modifier</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="peutGererRibs && formRib" class="form-section">
        <h3>{{ formRib.id ? 'Modifier le RIB' : 'Nouveau RIB' }}</h3>
        <p class="small muted">Enregistrer un nouveau RIB actif clôture automatiquement le RIB actif précédent à cette date de début (RG-REF-A05).</p>
        <div class="form-grid">
          <div><label class="form-label" for="rb-bq">Banque</label><input id="rb-bq" v-model="formRib.banque" class="form-control" maxlength="150"></div>
          <div><label class="form-label" for="rb-ag">Agence (facultatif)</label><input id="rb-ag" v-model="formRib.agence" class="form-control" maxlength="150"></div>
          <div><label class="form-label" for="rb-tit">Titulaire</label><input id="rb-tit" v-model="formRib.titulaire" class="form-control" maxlength="200"></div>
          <div><label class="form-label" for="rb-iban">IBAN / Numéro de compte</label><input id="rb-iban" v-model="formRib.iban" class="form-control" maxlength="50"></div>
          <div><label class="form-label" for="rb-dd">Date de début</label><input id="rb-dd" v-model="formRib.dateDebut" type="date" class="form-control"></div>
          <div><label class="form-label" for="rb-df">Date de fin (facultatif)</label><input id="rb-df" v-model="formRib.dateFin" type="date" class="form-control"></div>
          <div class="form-check"><input id="rb-act" v-model="formRib.actif" type="checkbox" class="form-check-input"><label class="form-check-label" for="rb-act">RIB actif</label></div>
        </div>
        <div class="d-flex justify-content-end gap-1 mt-2">
          <button v-if="formRib.id" type="button" class="btn btn-sm btn-light" @click="formRib = nouveauFormRib(modaleRib.tiers)">Nouveau RIB</button>
          <button type="button" class="btn btn-sm btn-primary" :disabled="modaleRib.envoi || !formRib.banque || !formRib.titulaire || !formRib.iban" @click="enregistrerRib">
            {{ formRib.id ? 'Enregistrer la modification' : 'Ajouter ce RIB' }}
          </button>
        </div>
      </div>
      <p v-else class="small muted mt-2 mb-0">Consultation seule : seul le rôle Finance peut ajouter ou modifier les coordonnées bancaires (RG-REF-A05).</p>
    </template>
    <template #pied>
      <button type="button" class="btn btn-light" @click="modaleRib = null">Fermer</button>
    </template>
  </Modal>
</template>
