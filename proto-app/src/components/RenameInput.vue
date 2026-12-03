<script setup lang="ts">
import { onMounted, ref } from 'vue'
const props = defineProps<{ value: string; label: string }>()
const emit = defineEmits<{ finish: [name: string] }>()
const input = ref<HTMLInputElement | null>(null)
let finished = false
function finish(cancel = false) {
  if (finished) return
  finished = true
  emit(
    'finish',
    cancel ? props.value : input.value?.value.trim() || props.value,
  )
}
onMounted(() => {
  input.value?.focus()
  input.value?.select()
})
</script>
<template>
  <input
    ref="input"
    class="rename-input"
    :aria-label="label"
    :value="value"
    maxlength="120"
    @blur="finish()"
    @keydown.enter.stop.prevent="!$event.isComposing && finish()"
    @keydown.esc.stop.prevent="finish(true)"
  />
</template>
<style scoped>
.rename-input {
  min-width: 0;
  width: 100%;
  padding: 5px 7px;
  border: 1px solid var(--primary);
  border-radius: 5px;
  color: inherit;
  font: inherit;
}
</style>
