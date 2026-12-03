<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 20 },
  strokeWidth: { type: Number, default: 1.8 },
})

const icons: Record<string, string[]> = {
  pencil: ['m4 16 12-12 4 4L8 20l-5 1 1-5Z','m14 6 4 4'],
  text: ['M4 6V4h16v2', 'M12 4v16', 'M8 20h8'],
  button: ['M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z', 'M9 12h6'],
  input: ['M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z', 'M8 9v6'],
  image: ['M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', 'm3 17 5-5 4 4 3-3 6 5', 'M16.5 7.5h.01'],
  rectangle: ['M3 5h18v14H3Z'],
  ellipse: ['M21 12a9 7 0 1 1-18 0 9 7 0 1 1 18 0Z'],
  triangle: ['m12 3 10 17H2Z'],
  line: ['M3 12h18'],
  layers: ['m12 3 9 5-9 5-9-5 9-5Z', 'm3 12 9 5 9-5', 'm3 16 9 5 9-5'],
  plus: ['M12 5v14', 'M5 12h14'],
  monitor: ['M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M8 21h8', 'M12 18v3'],
  tablet: ['M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z', 'M11 18h2'],
  smartphone: ['M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z', 'M11 18h2'],
  minus: ['M5 12h14'],
  maximize: ['M5 5h14v14H5Z'],
  restore: ['M8 8h11v11H8Z', 'M16 8V5H5v11h3'],
  fit: ['M8 3H5a2 2 0 0 0-2 2v3', 'M16 3h3a2 2 0 0 1 2 2v3', 'M8 21H5a2 2 0 0 1-2-2v-3', 'M16 21h3a2 2 0 0 0 2-2v-3'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  save: ['M5 3h12l4 4v14H3V3h2Z', 'M7 3v6h9V3', 'M7 21v-8h10v8'],
  share: ['M12 16V3', 'm7 8 5-5 5 5', 'M5 12v8h14v-8'],
  copy: ['M9 9h12v12H9V9Z', 'M15 9V3H3v12h6'],
  check: ['m5 12 4 4L19 6'],
  close: ['m6 6 12 12', 'm18 6-12 12'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'm6 7 1 14h10l1-14', 'M10 11v6', 'M14 11v6'],
  duplicate: ['M8 8h13v13H8V8Z', 'M16 8V3H3v13h5'],
  anchorLeft: ['M4 4v16', 'M7 8h10v8H7Z'],
  anchorCenterX: ['M12 3v18', 'M7 8h10v8H7Z'],
  anchorRight: ['M20 4v16', 'M7 8h10v8H7Z'],
  stretchX: ['M3 4v16', 'M21 4v16', 'M6 8h12v8H6Z', 'M9 12h6'],
  anchorTop: ['M4 4h16', 'M8 7h8v10H8Z'],
  anchorCenterY: ['M3 12h18', 'M8 7h8v10H8Z'],
  anchorBottom: ['M4 20h16', 'M8 7h8v10H8Z'],
  stretchY: ['M4 3h16', 'M4 21h16', 'M8 6h8v12H8Z', 'M12 9v6'],
  scale: ['M4 4h16v16H4Z', 'm8 16 8-8', 'M8 12V8h4', 'M16 12v4h-4'],
  alignLeft: ['M4 6h16', 'M4 10h10', 'M4 14h16', 'M4 18h10'],
  alignCenter: ['M4 6h16', 'M7 10h10', 'M4 14h16', 'M7 18h10'],
  alignRight: ['M4 6h16', 'M10 10h10', 'M4 14h16', 'M10 18h10'],
  chevronDown: ['m6 9 6 6 6-6'],
  cursor: ['m5 3 14 9-7 1-3 7L5 3Z'],
  info: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z', 'M12 11v6', 'M12 7h.01'],
  link: ['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'],
}

const paths = computed(() => icons[props.name] || icons.info)
</script>

<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="path in paths" :key="path" :d="path" />
  </svg>
</template>
