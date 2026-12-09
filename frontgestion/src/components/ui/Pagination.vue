<script setup>
defineProps({
  page: { type: Number, default: 0 },
  totalPages: { type: Number, default: 1 },
  totalElements: { type: Number, default: 0 },
})
const emit = defineEmits(['changer'])
</script>

<template>
  <div v-if="totalPages > 1 || totalElements > 0" class="d-flex justify-content-between align-items-center mt-3 small muted">
    <span>{{ totalElements }} élément{{ totalElements > 1 ? 's' : '' }} · page {{ page + 1 }} / {{ Math.max(1, totalPages) }}</span>
    <div v-if="totalPages > 1" class="d-flex gap-2">
      <button type="button" class="btn btn-sm btn-light" :disabled="page <= 0" @click="emit('changer', page - 1)">Précédent</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="page >= totalPages - 1" @click="emit('changer', page + 1)">Suivant</button>
    </div>
  </div>
</template>
