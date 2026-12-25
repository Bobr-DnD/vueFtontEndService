<script setup>
import { computed } from 'vue'
import Popover from '@/components/reusable/Popover.vue'

const props = defineProps({
    name: { type: String, default: '?' },
    description: { type: String, default: '' },
    level: { type: String, default: '' }, // perks only - current rank, e.g. "Рівень 1/2: ..."
    characteristics: { type: Object, default: () => ({}) } // entities only - e.g. a weapon's damage
})

// Generic key/value bag (same field EntityRowView already renders elsewhere)
// rather than a type-specific "damage" field - whatever characteristics a
// given entity type happens to carry just shows up here the same way.
const characteristicLines = computed(() =>
    Object.entries(props.characteristics ?? {}).map(([key, value]) => `${key}: ${value}`)
)

// Card space is tight, so it trades the description for just the first
// couple of characteristics (the ones most likely to matter at a glance,
// e.g. a weapon's damage) - the full description and every characteristic
// still show in the popover.
const cardCharacteristics = computed(() => characteristicLines.value.slice(0, 2))
</script>

<template>
    <Popover :text="[description || 'Опису немає', level, ...characteristicLines]"
        class="shrink-0 w-32 bg-brand-surface rounded p-1.5 text-xs md:hover:cursor-default cursor-pointer">
        <div class="font-semibold truncate">{{ name }}</div>
        <div v-if="level" class="text-brand-faint truncate">{{ level }}</div>
        <div v-for="line in cardCharacteristics" :key="line" class="text-brand-faint truncate">{{ line }}</div>
    </Popover>
</template>
