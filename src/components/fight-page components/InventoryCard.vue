<script setup>
import Popover from '@/components/reusable/Popover.vue'

defineProps({
    name: { type: String, default: '?' },
    description: { type: String, default: '' },
    level: { type: String, default: '' } // perks only - current rank, e.g. "Рівень 1/2: ..."
})
</script>

<template>
    <Popover :text="[description || 'Опису немає', level]"
        class="shrink-0 w-32 bg-brand-surface rounded p-1.5 text-xs md:hover:cursor-default cursor-pointer">
        <div class="font-semibold truncate">{{ name }}</div>
        <div v-if="description" class="text-brand-faint line-clamp-2">{{ description }}</div>
    </Popover>
</template>
