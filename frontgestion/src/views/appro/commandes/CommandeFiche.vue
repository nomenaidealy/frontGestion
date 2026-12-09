<script setup>
import { onMounted, ref, watch } from 'vue'
import { commandesApi } from '@/api/appro/commandes'
import { qte } from '@/api/appro/stocks'
import { dateFr, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Chargement from '@/components/ui/Chargement.vue'

// Squelette sprint 1 : lecture seule. Validation, envoi, avenants et réceptions arrivent au sprint 2.
const props = defineProps({ id: { type: [String, Number], required: true } })
const bc = ref(null)
const erreur = ref('')

async function charger() {
  try { bc.value = await commandesApi.lire(props.id); erreur.value = '' } catch (e) { erreur.value = e.message }
}
watch(() => props.id, charger)
onMounted(charger)
</script>

<template>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <Chargement v-else-if="!bc" />
  <template v-else>
    <PageHeader :titre="`Bon de commande ${bc.entete.reference}`" retour="/appro/commandes" retour-libelle="Bons de commande">
      <template #sous-titre>
        <p class="d-flex flex-wrap align-items-center gap-2">
          <Statut type="bc" :valeur="bc.entete.etat" />
          {{ bc.entete.fournisseur }} — commandé le {{ dateFr(bc.entete.dateCommande) }} par {{ bc.acheteur }}
          <template v-if="bc.entete.versionContrat > 1"> · version {{ bc.entete.versionContrat }}</template>
        </p>
      </template>
    </PageHeader>

    <div v-if="bc.motifClotureAnnulation" class="alert alert-light"><b>Motif :</b> {{ bc.motifClotureAnnulation }}</div>

    <div class="split">
      <section class="panel">
        <div class="panel-head"><h2>Lignes</h2></div>
        <div class="table-responsive">
          <table class="table">
            <thead><tr><th>Article</th><th class="num">Commandé</th><th class="num">PU HT</th><th class="num">TVA</th><th class="num">Montant HT</th><th class="num">Reçu</th><th class="num">Facturé</th></tr></thead>
            <tbody>
              <tr v-for="l in bc.lignes" :key="l.id">
                <td><span class="cell-main">{{ l.article }}</span><span class="cell-sub">{{ l.sku }}<template v-if="l.refDa"> · {{ l.refDa }}</template></span></td>
                <td class="num">{{ qte(l.qteCommandee) }} {{ l.unite }}</td>
                <td class="num">{{ ariary(l.prixUnitaireHt) }}</td>
                <td class="num">{{ l.tauxTva }} %</td>
                <td class="num">{{ ariary(l.montantHt) }}</td>
                <td class="num">{{ qte(l.qteAccepteeCumulee) }}</td>
                <td class="num">{{ qte(l.qteFactureeCumulee) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Commande</h2></div>
        <div class="panel-body">
          <dl class="facts" style="grid-template-columns:1fr">
            <div><dt>Imputation</dt><dd>{{ bc.entete.uniteImputation }} — exercice {{ bc.entete.exercice }}</dd></div>
            <div><dt>Livraison</dt><dd>{{ bc.entete.depot }}, prévue le {{ dateFr(bc.entete.dateLivraisonPrevue) }}</dd></div>
            <div><dt>Paiement</dt><dd>{{ bc.conditionsPaiement }} jours</dd></div>
            <div><dt>Consultation</dt><dd>{{ bc.consultation || '—' }}</dd></div>
            <div><dt>Valideur</dt><dd>{{ bc.valideur || '—' }}</dd></div>
            <div><dt>Frais annexes HT</dt><dd>{{ ariary(bc.fraisAnnexesHt) }}</dd></div>
            <div><dt>Total HT</dt><dd>{{ ariary(bc.entete.montantHt) }}</dd></div>
            <div><dt>TVA</dt><dd>{{ ariary(bc.montantTva) }}</dd></div>
            <div><dt>Total TTC</dt><dd style="font-size:1.25rem">{{ ariary(bc.entete.montantTtc) }}</dd></div>
            <div><dt>Montant engagé HT</dt><dd>{{ ariary(bc.montantEngageHt) }}</dd></div>
          </dl>
        </div>
      </section>
    </div>
  </template>
</template>
