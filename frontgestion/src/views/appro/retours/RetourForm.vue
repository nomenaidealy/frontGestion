<script setup>
// Création d'un bon de retour depuis une réception (P4, RG-RET-02..03) : /appro/retours/nouveau?idReception=…
// Les quantités sont plafonnées à la quarantaine restante ; le reliquat du BC n'est pas modifié.
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { receptionsApi } from '@/api/appro/receptions'
import { retoursApi, SUITES_RETOUR } from '@/api/appro/retours'
import { TYPES_RECLAMATION } from '@/api/appro/reclamations'
import { qte } from '@/api/appro/stocks'
import { useToast } from '@/composables/useToast'
import { aujourdhui } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const rec = ref(null)
const form = ref(null)
const erreur = ref('')
const erreurEnvoi = ref('')
const envoi = ref(false)

async function charger() {
  erreur.value = ''
  rec.value = null
  const idReception = Number(route.query.idReception)
  if (!idReception) { erreur.value = 'Ouvrez la saisie depuis la fiche de la réception (bouton « Bon de retour »).'; return }
  try {
    const r = await receptionsApi.lireFiche(idReception)
    rec.value = r
    // Une seule réclamation ouverte : on la présélectionne
    const ouvertes = (r.reclamations || []).filter((d) => d.etat !== 'CLOTUREE')
    form.value = {
      suite: 'AVOIR', motif: '', dateRetour: aujourdhui(), idReclamation: ouvertes.length === 1 ? ouvertes[0].id : null,
      lignes: r.lignes.filter((l) => Number(l.qteEnQuarantaine) > 0).map((l) => ({
        idReceptionLigne: l.id, article: l.article, sku: l.sku, unite: l.unite, numeroLot: l.numeroLot,
        max: Number(l.qteEnQuarantaine), quantite: Number(l.qteEnQuarantaine),
      })),
    }
  } catch (e) { erreur.value = e.message }
}
watch(() => route.query.idReception, charger)
onMounted(charger)

const reclamations = computed(() => (rec.value?.reclamations || []).filter((d) => d.etat !== 'CLOTUREE'))
const lignesRetournees = computed(() => (form.value?.lignes || []).filter((l) => Number(l.quantite) > 0))
const depasse = (l) => Number(l.quantite) > l.max + 1e-9 || Number(l.quantite) < 0

async function enregistrer() {
  erreurEnvoi.value = ''
  const f = form.value
  if (!f.idReclamation) { erreurEnvoi.value = 'Choisissez la réclamation à laquelle ce retour donne suite.'; return }
  if (!f.motif.trim()) { erreurEnvoi.value = 'Le motif du retour est obligatoire.'; return }
  if (!lignesRetournees.value.length) { erreurEnvoi.value = 'Saisissez au moins une quantité à retourner.'; return }
  if (f.lignes.some(depasse)) { erreurEnvoi.value = 'Une quantité dépasse la quarantaine disponible.'; return }
  envoi.value = true
  try {
    const r = await retoursApi.creer({
      idReception: rec.value.id, idReclamation: f.idReclamation, suite: f.suite, motif: f.motif.trim(), dateRetour: f.dateRetour || null,
      lignes: lignesRetournees.value.map((l) => ({ idReceptionLigne: l.idReceptionLigne, quantite: Number(l.quantite) })),
    })
    toast.ok(`Bon de retour ${r.entete.reference} créé`)
    router.push(`/appro/retours/${r.entete.id}`)
  } catch (e) { erreurEnvoi.value = e.message } finally { envoi.value = false }
}
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!rec" />
  <template v-else>
    <PageHeader titre="Nouveau bon de retour" :retour="`/appro/receptions/${rec.id}`" retour-libelle="Fiche réception">
      <template #sous-titre><p>Réception <b>{{ rec.reference }}</b> · BC {{ rec.refBc }} · {{ rec.fournisseur }}</p></template>
    </PageHeader>

    <div v-if="erreurEnvoi" class="alert alert-danger">{{ erreurEnvoi }}</div>

    <section class="panel">
      <div class="panel-head"><h2>Retour</h2></div>
      <div class="panel-body">
        <div class="choice">
          <label v-for="(lib, k) in SUITES_RETOUR" :key="k">
            <input v-model="form.suite" type="radio" name="suite" :value="k">
            <span><b>{{ lib }}</b>{{ k === 'AVOIR' ? 'Le fournisseur émet un avoir (traité par la Finance).' : 'Le fournisseur relivre la marchandise (nouvelle réception).' }}</span>
          </label>
        </div>
        <div class="form-grid mt-2">
          <div><label class="form-label" for="dr">Date du retour</label><input id="dr" v-model="form.dateRetour" type="date" class="form-control"></div>
          <div>
            <label class="form-label" for="rc">Réclamation</label>
            <select v-if="reclamations.length" id="rc" v-model="form.idReclamation" class="form-select">
              <option :value="null" disabled>Choisir…</option>
              <option v-for="d in reclamations" :key="d.id" :value="d.id">{{ d.reference }} — {{ TYPES_RECLAMATION[d.type] || d.type }}</option>
            </select>
            <p v-else class="small muted mb-0">Aucune réclamation ouverte. <RouterLink :to="`/appro/receptions/${rec.id}`">Enregistrez-la depuis la réception</RouterLink> avant le retour.</p>
          </div>
          <div class="full"><label class="form-label" for="mo">Motif (obligatoire)</label><textarea id="mo" v-model="form.motif" rows="2" class="form-control"></textarea></div>
        </div>
      </div>
    </section>

    <section class="panel" style="margin-top:18px">
      <div class="panel-head"><div><h2>Quantités retournées</h2><p>Plafonnées à la quantité encore en quarantaine. Le reliquat du bon de commande reste inchangé.</p></div></div>
      <Vide v-if="!form.lignes.length" titre="Rien en quarantaine" texte="Aucune quantité refusée n'est disponible pour un retour sur cette réception." />
      <div v-else class="table-responsive">
        <table class="table">
          <thead><tr><th>Article</th><th class="num">En quarantaine</th><th style="width:140px">À retourner</th></tr></thead>
          <tbody>
            <tr v-for="l in form.lignes" :key="l.idReceptionLigne">
              <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}<template v-if="l.numeroLot"> · lot {{ l.numeroLot }}</template></span></td>
              <td class="num">{{ qte(l.max) }} {{ l.unite }}</td>
              <td>
                <input v-model.number="l.quantite" type="number" min="0" :max="l.max" step="any" class="form-control form-control-sm" :class="{ 'is-invalid': depasse(l) }" :aria-label="`Quantité retournée ${l.article}`">
                <div v-if="depasse(l)" class="invalid-feedback">Max {{ qte(l.max) }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="form-actions">
      <RouterLink :to="`/appro/receptions/${rec.id}`" class="btn btn-light">Annuler</RouterLink>
      <button type="button" class="btn btn-primary" :disabled="envoi || !form.lignes.length || !reclamations.length" @click="enregistrer">Créer le bon de retour</button>
    </div>
  </template>
</template>
