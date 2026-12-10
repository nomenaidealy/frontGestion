<script setup>
// Saisie / modification d'une réception (P4, RG-REC-01..07).
// Création : /appro/receptions/nouvelle?idBc=… (préremplie par preparation(idBc)).
// Modification : /appro/receptions/:id/modifier (magasinier en brouillon, contrôleur qualité pour la ventilation).
// La traçabilité, le reliquat et le plafond de surplus viennent toujours de preparation(idBc).
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { receptionsApi } from '@/api/appro/receptions'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { useAuth } from '@/composables/useAuth'
import { aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'

const props = defineProps({ id: { type: [String, Number], default: null } })
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { peut } = useAuth()

const edition = computed(() => props.id !== null && props.id !== undefined)
const entete = ref(null)   // préparation du BC (+ référence/état/version de la réception en modification)
const form = ref(null)     // { numBl, dateReception, autoriserSurplus, motifSurplus, lignes[] }
const erreur = ref('')
const erreurEnvoi = ref('')
const envoi = ref(false)

const n = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v))

function ligne(p, saisie = null) {
  const reliquat = n(p.reliquat)
  return {
    idBcLigne: p.idBcLigne, article: p.article, sku: p.sku, unite: p.unite, categorie: p.categorie, tracabilite: p.tracabilite || 'AUCUN',
    typeArticle: p.typeArticle || saisie?.typeArticle || 'PRODUIT',
    qteCommandee: n(p.qteCommandee), reliquat,
    qteBl: saisie ? n(saisie.qteBl) : reliquat,
    qteRecue: saisie ? n(saisie.qteRecue) : reliquat,
    qteAcceptee: saisie ? n(saisie.qteAcceptee) : reliquat,
    qteRefusee: saisie ? n(saisie.qteRefusee) : 0,
    numeroLot: saisie?.numeroLot || '', dateExpiration: saisie?.dateExpiration || '', numerosSerie: '', motifRefus: saisie?.motifRefus || '',
  }
}

async function charger() {
  erreur.value = ''
  entete.value = null
  form.value = null
  try {
    if (edition.value) {
      const f = await receptionsApi.lire(props.id)
      if (!f.actions?.peutModifier) { erreur.value = `La réception ${f.entete.reference} n'est plus modifiable.`; return }
      // Préparation facultative ici : sans elle, pas de traçabilité ni de plafond de surplus affichés
      let p = null
      try { p = await receptionsApi.preparation(f.entete.idBc) } catch { /* BC hors préparation */ }
      const parLigne = Object.fromEntries((p?.lignes || []).map((l) => [l.idBcLigne, l]))
      entete.value = {
        idBc: f.entete.idBc, referenceBc: f.entete.referenceBc, fournisseur: f.entete.fournisseur, depot: f.entete.depot,
        idDepot: p?.idDepot ?? null, etatBc: p?.etatBc ?? null, plafondSurplusPct: p?.plafondSurplusPct ?? 0,
        reference: f.entete.reference, etat: f.entete.etat, version: f.entete.version,
      }
      form.value = {
        numBl: f.entete.numBl, dateReception: f.entete.dateReception, autoriserSurplus: !!f.entete.autoriserSurplus, motifSurplus: f.motifSurplus || '',
        // Les lignes déjà saisies, complétées par la préparation (traçabilité, reliquat)
        lignes: f.lignes.map((s) => ligne(parLigne[s.idBcLigne] || { ...s, reliquat: n(s.qteCommandee) - n(s.qteAccepteeCumulee) }, s)),
      }
    } else {
      const idBc = Number(route.query.idBc)
      if (!idBc) { erreur.value = 'Ouvrez la saisie depuis la fiche du bon de commande (bouton « Réceptionner »).'; return }
      const p = await receptionsApi.preparation(idBc)
      entete.value = { ...p }
      form.value = { numBl: '', dateReception: aujourdhui(), autoriserSurplus: false, motifSurplus: '', lignes: p.lignes.map((l) => ligne(l)) }
    }
  } catch (e) { erreur.value = e.message }
}
watch(() => [props.id, route.query.idBc], charger)
onMounted(charger)

// Ventilation : accepté = reçu − refusé (modifiable ensuite par le contrôleur qualité).
// Un service n'a pas de BL : la quantité « BL » suit la quantité réalisée.
const estService = (l) => l.typeArticle === 'SERVICE'
function majRecue(l) {
  l.qteAcceptee = Math.max(0, n(l.qteRecue) - n(l.qteRefusee))
  if (estService(l)) l.qteBl = l.qteRecue
}
function majRefusee(l) { l.qteAcceptee = Math.max(0, n(l.qteRecue) - n(l.qteRefusee)) }
function majAcceptee(l) { l.qteRefusee = Math.max(0, n(l.qteRecue) - n(l.qteAcceptee)) }

const plafond = (l) => l.reliquat + (form.value?.autoriserSurplus ? (l.qteCommandee * n(entete.value?.plafondSurplusPct)) / 100 : 0)
const incoherente = (l) => Math.abs(n(l.qteAcceptee) + n(l.qteRefusee) - n(l.qteRecue)) > 1e-9
const depassePlafond = (l) => n(l.qteAcceptee) > plafond(l) + 1e-9
const surplusSaisi = computed(() => form.value?.lignes.some((l) => n(l.qteAcceptee) > l.reliquat + 1e-9))
const lignesSaisies = computed(() => (form.value?.lignes || []).filter((l) => n(l.qteBl) > 0 || n(l.qteRecue) > 0))
// Que des services : on constate un « service fait », la référence (PV, attestation) devient facultative
const queDesServices = computed(() => (form.value?.lignes || []).length > 0 && form.value.lignes.every(estService))
const blObligatoire = computed(() => lignesSaisies.value.some((l) => !estService(l)))

async function enregistrer() {
  erreurEnvoi.value = ''
  const f = form.value
  if (!f.numBl.trim() && blObligatoire.value) { erreurEnvoi.value = 'Le numéro de BL est obligatoire.'; return }
  if (!lignesSaisies.value.length) { erreurEnvoi.value = 'Saisissez au moins une ligne reçue.'; return }
  if (lignesSaisies.value.some(incoherente)) { erreurEnvoi.value = 'Sur chaque ligne, reçu = accepté + refusé.'; return }
  if (f.autoriserSurplus && !f.motifSurplus.trim()) { erreurEnvoi.value = 'Le motif du surplus est obligatoire.'; return }
  const corps = {
    idBc: entete.value.idBc,
    idDepot: entete.value.idDepot,
    numBl: f.numBl.trim(),
    dateReception: f.dateReception || null,
    autoriserSurplus: f.autoriserSurplus,
    motifSurplus: f.autoriserSurplus ? f.motifSurplus.trim() : null,
    lignes: lignesSaisies.value.map((l) => ({
      idBcLigne: l.idBcLigne,
      qteBl: estService(l) ? n(l.qteRecue) : n(l.qteBl), qteRecue: n(l.qteRecue), qteAcceptee: n(l.qteAcceptee), qteRefusee: n(l.qteRefusee),
      numeroLot: !estService(l) && l.tracabilite === 'LOT' ? (l.numeroLot.trim() || null) : null,
      dateExpiration: l.tracabilite === 'LOT' ? (l.dateExpiration || null) : null,
      numerosSerie: l.tracabilite === 'SERIE' ? (l.numerosSerie.trim() || null) : null,
      motifRefus: n(l.qteRefusee) > 0 ? (l.motifRefus.trim() || null) : null,
    })),
  }
  envoi.value = true
  try {
    const r = edition.value
      ? await receptionsApi.modifier(props.id, corps, entete.value.version)
      : await receptionsApi.creer(corps)
    toast.ok(edition.value ? `Réception ${r.entete.reference} modifiée` : `Réception ${r.entete.reference} enregistrée`)
    router.push(`/appro/receptions/${r.entete.id}`)
  } catch (e) {
    erreurEnvoi.value = e.message
    if (e.status === 409 && edition.value) charger()
  } finally { envoi.value = false }
}

// Le demandeur (hors service Appro) vient de sa DA : il y retourne, il n'a pas accès au BC
const demandeurSeul = !peut('appro.receptions.saisir')
const retour = computed(() => {
  if (edition.value) return `/appro/receptions/${props.id}`
  if (demandeurSeul) return route.query.idDa ? `/appro/demandes/${route.query.idDa}` : '/appro/demandes'
  return entete.value?.idBc ? `/appro/commandes/${entete.value.idBc}` : '/appro/receptions'
})
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!form" />
  <template v-else>
    <PageHeader :titre="edition ? `Modifier la réception ${entete.reference}` : queDesServices ? 'Constater le service fait' : 'Nouvelle réception'" :retour="retour" :retour-libelle="edition ? 'Fiche réception' : demandeurSeul ? 'Ma demande' : 'Bon de commande'">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut v-if="edition" type="reception" :valeur="entete.etat" />
          <span>BC <b>{{ entete.referenceBc }}</b> · {{ entete.fournisseur }}<template v-if="!queDesServices"> · dépôt {{ entete.depot }}</template></span>
          <Statut v-if="entete.etatBc" type="bc" :valeur="entete.etatBc" />
        </p>
      </template>
    </PageHeader>

    <div v-if="erreurEnvoi" class="alert alert-danger">{{ erreurEnvoi }}</div>

    <section class="panel">
      <div class="panel-head"><h2>{{ queDesServices ? 'Service fait' : 'Bon de livraison' }}</h2></div>
      <div class="panel-body">
        <div class="form-grid">
          <div v-if="queDesServices"><label class="form-label" for="bl">Référence du PV ou de l'attestation <span class="muted">(facultatif)</span></label><input id="bl" v-model="form.numBl" class="form-control"></div>
          <div v-else><label class="form-label" for="bl">N° de BL fournisseur</label><input id="bl" v-model="form.numBl" class="form-control"></div>
          <div><label class="form-label" for="dr">{{ queDesServices ? 'Date de réalisation' : 'Date de réception' }}</label><input id="dr" v-model="form.dateReception" type="date" class="form-control"></div>
          <div v-if="!demandeurSeul" class="full">
            <div class="form-check">
              <input id="surplus" v-model="form.autoriserSurplus" type="checkbox" class="form-check-input">
              <label for="surplus" class="form-check-label">Autoriser le surplus (au plus +{{ qte(entete.plafondSurplusPct) }} % de la quantité commandée, augmente l'engagement)</label>
            </div>
          </div>
          <div v-if="form.autoriserSurplus" class="full">
            <label class="form-label" for="ms">Motif du surplus (obligatoire)</label>
            <textarea id="ms" v-model="form.motifSurplus" rows="2" class="form-control"></textarea>
          </div>
        </div>
        <div v-if="surplusSaisi && !form.autoriserSurplus" class="alert alert-warning mt-2 mb-0">
          Une quantité acceptée dépasse le reliquat : cochez « Autoriser le surplus » avec un motif, sinon la réception sera refusée.
        </div>
      </div>
    </section>

    <section class="panel" style="margin-top:18px">
      <div class="panel-head"><div><h2>{{ queDesServices ? 'Prestations réalisées' : 'Lignes reçues' }}</h2>
        <p v-if="queDesServices">Réalisé = accepté + non conforme. La partie non conforme reste à réaliser ; laissez une ligne à 0 si rien n'a été fait.</p>
        <p v-else>Reçu = accepté + refusé. Le refusé part en quarantaine (sans valeur) ; un service refusé reste simplement à réaliser. Laissez une ligne à 0 si rien n'a été livré.</p>
      </div></div>
      <Vide v-if="!form.lignes.length" titre="Aucune ligne à réceptionner" texte="Toutes les lignes de ce bon de commande ont déjà été reçues." />
      <div v-else class="table-responsive">
        <table class="table">
          <thead>
            <tr v-if="queDesServices"><th>Service</th><th class="num">Reste à réaliser</th><th style="width:100px">Réalisée</th><th style="width:100px">Acceptée</th><th style="width:100px">Non conforme</th><th>Motif</th></tr>
            <tr v-else><th>Article</th><th class="num">Reliquat</th><th style="width:100px">Qté BL</th><th style="width:100px">Reçue</th><th style="width:100px">Acceptée</th><th style="width:100px">Refusée</th><th>Motif refus / traçabilité</th></tr>
          </thead>
          <tbody>
            <tr v-for="l in form.lignes" :key="l.idBcLigne">
              <td>
                <span class="cell-main">{{ l.article }}</span>
                <span class="cell-sub">{{ l.sku }} · commandé {{ qte(l.qteCommandee) }} {{ l.unite }}<template v-if="estService(l)"> · service</template></span>
                <span v-if="!estService(l) && n(l.qteBl) > n(l.qteRecue)" class="status wait mt-2">Manquant {{ qte(n(l.qteBl) - n(l.qteRecue)) }}</span>
              </td>
              <td class="num">{{ qte(l.reliquat) }} {{ l.unite }}</td>
              <td v-if="estService(l) && !queDesServices" class="muted small">—</td>
              <template v-else-if="estService(l)" />
              <td v-else><input v-model.number="l.qteBl" type="number" min="0" step="any" class="form-control form-control-sm" :aria-label="`Quantité BL ${l.article}`"></td>
              <td><input v-model.number="l.qteRecue" type="number" min="0" step="any" class="form-control form-control-sm" :aria-label="`Quantité reçue ${l.article}`" @input="majRecue(l)"></td>
              <td>
                <input v-model.number="l.qteAcceptee" type="number" min="0" step="any" class="form-control form-control-sm" :class="{ 'is-invalid': depassePlafond(l) || incoherente(l) }"
                       :aria-label="`Quantité acceptée ${l.article}`" @input="majAcceptee(l)">
                <div v-if="depassePlafond(l)" class="invalid-feedback">Max {{ qte(plafond(l)) }}</div>
              </td>
              <td><input v-model.number="l.qteRefusee" type="number" min="0" step="any" class="form-control form-control-sm" :aria-label="`Quantité refusée ${l.article}`" @input="majRefusee(l)"></td>
              <td>
                <input v-if="n(l.qteRefusee) > 0" v-model="l.motifRefus" class="form-control form-control-sm" :placeholder="estService(l) ? 'Motif de non-conformité' : 'Motif du refus'" :aria-label="`Motif refus ${l.article}`">
                <div v-if="!estService(l) && l.tracabilite === 'LOT'" class="d-flex gap-1 mt-2">
                  <input v-model="l.numeroLot" class="form-control form-control-sm" placeholder="N° de lot" :aria-label="`Lot ${l.article}`">
                  <input v-model="l.dateExpiration" type="date" class="form-control form-control-sm" :aria-label="`Expiration ${l.article}`" title="Date d'expiration">
                </div>
                <textarea v-else-if="!estService(l) && l.tracabilite === 'SERIE'" v-model="l.numerosSerie" rows="2" class="form-control form-control-sm mt-2"
                          placeholder="N° de série séparés par des virgules ou des espaces" :aria-label="`Numéros de série ${l.article}`"></textarea>
                <span v-if="(estService(l) || l.tracabilite === 'AUCUN') && !(n(l.qteRefusee) > 0)" class="muted small">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="form-actions">
      <RouterLink :to="retour" class="btn btn-light">Annuler</RouterLink>
      <button type="button" class="btn btn-primary" :disabled="envoi || !form.lignes.length" @click="enregistrer">{{ edition ? 'Enregistrer les modifications' : queDesServices ? 'Enregistrer le service fait' : 'Enregistrer la réception' }}</button>
    </div>
  </template>
</template>
