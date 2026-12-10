<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { reportingApi } from '@/api/reporting'
import { initiales } from '@/utils/format'
import Icon from '@/components/ui/Icon.vue'
import Cloche from '@/components/ui/Cloche.vue'

const route = useRoute()
const router = useRouter()
const { currentUser: user, a, peut, logout } = useAuth()

const menuOuvert = ref(false)        // tiroir sur mobile
const menuUtilisateur = ref(false)
// barre latérale repliée (icônes seules) sur grand écran ; préférence gardée dans ce navigateur
const CLE_REPLIE = 'sirh.menuReplie'
const replie = ref(false)
try { replie.value = localStorage.getItem(CLE_REPLIE) === '1' } catch { /* stockage indisponible */ }
function basculerReplie() {
  replie.value = !replie.value
  try { localStorage.setItem(CLE_REPLIE, replie.value ? '1' : '0') } catch { /* sans effet */ }
}
function boutonMenu() {
  if (window.matchMedia('(max-width: 991.98px)').matches) menuOuvert.value = true
  else basculerReplie()
}
const compteurs = ref({})            // nombres affichés dans la barre latérale (ce qui attend l'utilisateur)

async function rafraichirCompteurs() {
  try { compteurs.value = await reportingApi.accueil() } catch { /* compteurs facultatifs */ }
}

// Menu organisé par domaine ; chaque entrée n'apparaît qu'aux rôles concernés.
const groupes = computed(() => [
  {
    titre: null,
    liens: [
      { to: '/', icone: 'home', libelle: 'Accueil', exact: true },
      user.value?.idEmploye && { to: '/mon-contrat', icone: 'file', libelle: 'Mon contrat' },
      user.value?.idEmploye && { to: '/ma-fiche-poste', icone: 'briefcase', libelle: 'Ma fiche de poste' },
      a('Manager', 'RH', 'DG', 'Finance', 'ADMIN') && { to: '/contrats/demandes', icone: 'route', libelle: 'Demandes de contrat', compte: compteurs.value.demandesContratATraiter },
      { to: '/mes-taches', icone: 'clipboard', libelle: 'Mes tâches', compte: compteurs.value.tachesOnboarding },
      { to: '/mes-evaluations', icone: 'calendar', libelle: 'Mes évaluations', compte: compteurs.value.evaluationsAVenir },
    ],
  },
  {
    titre: 'Besoins et postes',
    liens: [
      peut('besoins.consulter') && { to: '/besoins', icone: 'inbox', libelle: 'Besoins', compte: compteurs.value.validationsAFaire },
      a('Manager', 'RH', 'DG') && { to: '/besoins/nouveau', icone: 'plus', libelle: 'Exprimer un besoin' },
      peut('postes.consulter') && { to: '/postes', icone: 'briefcase', libelle: 'Postes', compte: compteurs.value.postesAValider },
      { to: '/organigramme', icone: 'tree', libelle: 'Organigramme' },
      { to: '/delegations', icone: 'swap', libelle: 'Délégations' },
    ],
  },
  a('RH') && {
    titre: 'Recrutement',
    liens: [
      { to: '/offres', icone: 'flag', libelle: "Offres d'emploi" },
      { to: '/candidatures', icone: 'users', libelle: 'Candidatures' },
      { to: '/propositions', icone: 'send', libelle: 'Propositions' },
      { to: '/candidatures/niveaux', icone: 'route', libelle: 'Niveaux de sélection' },
    ],
  },
  a('RH', 'DG', 'ADMIN') && {
    titre: 'Personnel',
    liens: [
      { to: '/personnel', icone: 'user', libelle: 'Employés' },
      a('RH') && { to: '/contrats/echeances', icone: 'file', libelle: 'Contrats à échéance' },
      { to: '/onboarding', icone: 'check', libelle: 'Onboarding' },
    ],
  },
  {
    titre: 'Achats',
    liens: [
      peut('appro.demandes.consulter') && { to: '/appro/demandes', icone: 'cart', libelle: "Demandes d'achat" },
      peut('appro.consultations.consulter') && { to: '/appro/consultations', icone: 'scale', libelle: 'Consultations' },
      peut('appro.commandes.consulter') && { to: '/appro/commandes', icone: 'truck', libelle: 'Bons de commande' },
      peut('appro.receptions.consulter') && { to: '/appro/receptions', icone: 'inbox', libelle: 'Réceptions' },
      peut('appro.retours.consulter') && { to: '/appro/retours', icone: 'swap', libelle: 'Retours fournisseur' },
      peut('appro.reclamations.consulter') && { to: '/appro/reclamations', icone: 'alert', libelle: 'Réclamations' },
    ],
  },
  {
    titre: 'Stocks',
    liens: [
      peut('appro.stocks.consulter') && { to: '/appro/stocks', icone: 'box', libelle: 'État des stocks' },
      peut('appro.servicesAchetes.consulter') && { to: '/appro/services-achetes', icone: 'clipboard', libelle: 'Services achetés' },
      peut('appro.inventaires.consulter') && { to: '/appro/inventaires', icone: 'clipboard', libelle: 'Inventaires' },
      peut('appro.immobilisations.consulter') && { to: '/appro/immobilisations', icone: 'chart', libelle: 'Parc immobilisé' },
      peut('appro.entrepots.consulter') && { to: '/appro/entrepots', icone: 'warehouse', libelle: 'Dépôts & Emplacements' },
    ],
  },
  {
    titre: 'Comptabilité fournisseurs',
    liens: [
      peut('appro.factures.consulter') && { to: '/appro/factures', icone: 'file', libelle: 'Factures fournisseurs' },
      peut('appro.avoirs.consulter') && { to: '/appro/avoirs', icone: 'swap', libelle: 'Avoirs fournisseurs' },
      peut('appro.paiements.consulter') && { to: '/appro/paiements', icone: 'wallet', libelle: 'Paiements fournisseurs' },
    ],
  },
  {
    titre: 'Référentiels achats',
    liens: [
      peut('appro.articles.consulter') && { to: '/appro/produits', icone: 'box', libelle: 'Produits & Unités' },
      peut('appro.articles.consulter') && { to: '/appro/services', icone: 'tag', libelle: 'Services' },
      peut('appro.articles.consulter') && { to: '/appro/catalogue-immobilisations', icone: 'building', libelle: 'Immobilisations' },
      peut('appro.fournisseurs.consulter') && { to: '/appro/fournisseurs', icone: 'building', libelle: 'Fournisseurs' },
      peut('appro.tarifs.consulter') && { to: '/appro/tarifs', icone: 'tag', libelle: 'Tarifs fournisseur' },
      peut('appro.politique.consulter') && { to: '/appro/politique', icone: 'settings', libelle: 'Politique & Seuils' },
    ],
  },
  a('RH', 'DG', 'Finance', 'ADMIN') && {
    titre: 'Pilotage',
    liens: [
      { to: '/tableau-de-bord', icone: 'chart', libelle: 'Tableau de bord' },
      { to: '/finance/budgets', icone: 'wallet', libelle: 'Budgets', compte: compteurs.value.budgetsAValider },
      { to: '/finance/grille', icone: 'list', libelle: 'Grille salariale', compte: compteurs.value.grillesAValider },
    ],
  },
  a('ADMIN', 'RH', 'DG') && {
    titre: 'Administration',
    liens: [
      { to: '/fiches-poste', icone: 'file', libelle: 'Fiches de poste' },
      a('ADMIN') && { to: '/admin/utilisateurs', icone: 'key', libelle: 'Utilisateurs', compte: compteurs.value.inscriptionsAValider },
      { to: '/admin/referentiels', icone: 'settings', libelle: 'Référentiels' },
      { to: '/admin/unites', icone: 'building', libelle: 'Unités' },
      { to: '/admin/circuit', icone: 'route', libelle: 'Circuit de validation' },
      a('ADMIN', 'RH') && { to: '/admin/onboarding', icone: 'clipboard', libelle: "Modèles d'onboarding" },
      a('ADMIN', 'DG') && { to: '/admin/audit', icone: 'shield', libelle: "Journal d'audit" },
    ],
  },
].filter(Boolean).map((g) => ({ ...g, liens: g.liens.filter(Boolean) })).filter((g) => g.liens.length))

// Sections déroulables : état ouvert/fermé par module, gardé dans ce navigateur.
// Par défaut, seule la section contenant la page courante est ouverte.
const CLE_SECTIONS = 'sirh.menuSections'
const sections = ref({})
try { sections.value = JSON.parse(localStorage.getItem(CLE_SECTIONS) || '{}') } catch { /* stockage indisponible */ }
const lienActif = (l) => (l.exact ? route.path === l.to : route.path === l.to || route.path.startsWith(l.to + '/'))
const contientActif = (g) => g.liens.some(lienActif)
const estOuvert = (g) => !g.titre || (sections.value[g.titre] ?? contientActif(g))
function basculerSection(g) {
  sections.value = { ...sections.value, [g.titre]: !estOuvert(g) }
  try { localStorage.setItem(CLE_SECTIONS, JSON.stringify(sections.value)) } catch { /* sans effet */ }
}
const totalSection = (g) => g.liens.reduce((s, l) => s + (Number(l.compte) || 0), 0)
// Barre en icônes seules (grand écran) : pas de titres, donc tous les liens restent visibles
const grandEcran = window.matchMedia('(min-width: 992px)')
const icones = ref(false)
const majIcones = () => { icones.value = replie.value && grandEcran.matches }
watch(replie, majIcones, { immediate: true })
grandEcran.addEventListener?.('change', majIcones)
onBeforeUnmount(() => grandEcran.removeEventListener?.('change', majIcones))
// En arrivant sur une page d'une section fermée, on l'ouvre
watch(() => route.path, () => {
  for (const g of groupes.value) {
    if (g.titre && contientActif(g) && sections.value[g.titre] === false) {
      sections.value = { ...sections.value, [g.titre]: true }
    }
  }
})

const roleAffiche = computed(() => (user.value?.roles || []).filter((r) => r !== 'Employe').join(', ') || 'Employé')

watch(() => route.fullPath, () => {
  menuOuvert.value = false
  menuUtilisateur.value = false
  rafraichirCompteurs()
})

const fermerMenu = (e) => { if (!e.target.closest('.user-zone')) menuUtilisateur.value = false }
onMounted(() => { rafraichirCompteurs(); document.addEventListener('click', fermerMenu) })
onBeforeUnmount(() => document.removeEventListener('click', fermerMenu))

async function deconnecter() {
  await logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <div class="shell" :class="{ 'menu-ouvert': menuOuvert, replie }">
    <aside class="shell-side" aria-label="Menu principal">
      <RouterLink to="/" class="side-brand">
        <span class="side-brand-mark">ERP</span>
        <span><b>ERP Modulaire</b><small>SIRH & Approvisionnement</small></span>
      </RouterLink>

      <nav>
        <div v-for="(g, i) in groupes" :key="i" class="side-group">
          <button v-if="g.titre" type="button" class="side-group-title section-toggle" :aria-expanded="estOuvert(g)" :aria-controls="`section-${i}`" @click="basculerSection(g)">
            <span>{{ g.titre }}</span>
            <span v-if="!estOuvert(g) && totalSection(g)" class="side-count" :aria-label="`${totalSection(g)} en attente`">{{ totalSection(g) }}</span>
            <Icon name="back" class="section-chevron" :class="{ ouvert: estOuvert(g) }" />
          </button>
          <div v-show="icones || estOuvert(g)" :id="`section-${i}`">
            <RouterLink v-for="l in g.liens" :key="l.to" :to="l.to" class="side-link" :title="replie ? l.libelle : null">
              <Icon :name="l.icone" />
              <span>{{ l.libelle }}</span>
              <span v-if="l.compte" class="side-count" :aria-label="`${l.compte} en attente`">{{ l.compte }}</span>
            </RouterLink>
          </div>
        </div>
      </nav>

      <div class="side-foot">
        <a href="/emplois" target="_blank" rel="noopener" class="side-link" :title="replie ? 'Site carrières' : null">
          <Icon name="globe" /> <span>Site carrières</span>
        </a>
        <button type="button" class="side-toggle" :aria-label="replie ? 'Déplier le menu' : 'Replier le menu'" @click="basculerReplie">
          <Icon name="back" /> <span>Replier le menu</span>
        </button>
      </div>
    </aside>
    <div class="scrim" @click="menuOuvert = false"></div>

    <div class="shell-main">
      <header class="topbar">
        <button type="button" class="icon-btn topbar-burger" aria-label="Afficher ou replier le menu" @click="boutonMenu">
          <Icon name="menu" />
        </button>
        <div class="topbar-crumbs">
          <template v-if="compteurs.unite">{{ compteurs.unite }} · </template><b>{{ compteurs.poste || roleAffiche }}</b>
        </div>
        <div class="topbar-actions">
          <Cloche @lu="rafraichirCompteurs" />
          <div class="user-zone" style="position:relative">
            <button type="button" class="user-chip" :aria-expanded="menuUtilisateur" @click="menuUtilisateur = !menuUtilisateur">
              <span class="avatar">{{ initiales(user?.nomComplet || user?.login) }}</span>
              <span class="user-txt"><b>{{ user?.nomComplet || user?.login }}</b><small>{{ roleAffiche }}</small></span>
            </button>
            <div v-if="menuUtilisateur" class="menu">
              <RouterLink to="/profil">Mon profil et mot de passe</RouterLink>
              <RouterLink to="/delegations">Mes délégations</RouterLink>
              <hr>
              <button type="button" @click="deconnecter">Se déconnecter</button>
            </div>
          </div>
        </div>
      </header>

      <main class="page" :class="route.meta.etroit ? 'page-narrow' : ''">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<style scoped>
/* Titre de section cliquable (menu déroulant par module) */
.section-toggle {
  display: flex; align-items: center; gap: 6px; width: 100%; border: 0; background: transparent; cursor: pointer;
  text-align: left; border-radius: 6px; padding-top: 4px; padding-bottom: 4px; margin-bottom: 2px;
}
.section-toggle:hover { color: #fff; background: rgba(255, 255, 255, .04); }
.section-toggle > span:first-child { flex: 1; }
.section-chevron { width: 14px; height: 14px; flex: none; transform: rotate(180deg); transition: transform .18s; }
.section-chevron.ouvert { transform: rotate(-90deg); }
</style>
