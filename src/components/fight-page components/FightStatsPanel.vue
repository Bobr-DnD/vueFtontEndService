<script setup>
import { ref, computed } from 'vue'
import ProgressiveBar from '@/components/reusable/ProgressiveBar.vue'
import HorizontalNumberPicker from '../reusable/HorizontalNumberPicker.vue';
import { CursorArrowRippleIcon } from '@heroicons/vue/24/solid';

const props = defineProps({
    isAdmin: { type: Boolean, default: false },
    selectedEnemy: { type: Object, default: null }, // GM mode: the enemy picked in the top bar
    character: { type: Object, default: null },      // player mode: their own character
    perks: { type: Array, default: () => [] },        // session.perks catalog, to resolve enemy.perks / loadout perksIds
    entities: { type: Array, default: () => [] }      // session.entities catalog, to resolve enemy.entities / loadout itemsIds
})

const emit = defineEmits(['update-enemy-health', 'update-character-health'])

function perkName(id) {
    return props.perks.find(p => p.id === id)?.name ?? '?'
}

function entityName(id) {
    return props.entities.find(e => e.id === id)?.name ?? '?'
}

// Full objects (not just the name) for the loadout detail panel, which also
// shows each item/perk's description.
function entityOf(id) {
    return props.entities.find(e => e.id === id) ?? null
}

function perkOf(id) {
    return props.perks.find(p => p.id === id) ?? null
}

// Admin editing an enemy's health - a plain number input has no built-in
// bound, so without clamping here an admin could type e.g. 999 into a 25-max
// health bar and the bar/value would just go nonsensically over max.
function onHealthInput(health, value) {
    const num = Number(value)
    if (Number.isNaN(num)) return
    const clamped = Math.max(health.min ?? 0, Math.min(health.max, num))
    emit('update-enemy-health', { healthId: health.id, value: clamped })
}

// Player editing their own health - same click-to-reveal delta picker used
// on the regular character page (CharacterPageView.vue), so the interaction
// is consistent wherever a player adjusts their own HP. The picker's own
// min/max (-h.value .. h.max-h.value) already keep the result in bounds.
//
// This is teleported to <body> and positioned as a `fixed` popover (same
// pattern as VerticalNumberPicker.vue's hint bubble) rather than rendered
// inline - the panel has a fixed height and must never scroll or grow, so
// the popover can't be a layout child of it at all, or opening it would
// either get clipped or force a scrollbar.
const openHealthId = ref(null)
const popoverStyle = ref({})

function togglePicker(healthId, event) {
    if (openHealthId.value === healthId) {
        openHealthId.value = null
        return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    popoverStyle.value = { top: `${rect.bottom + 4}px`, left: `${rect.left}px` }
    openHealthId.value = healthId
}

function closePicker() {
    openHealthId.value = null
}

const pickerHealth = computed(() => props.character?.health?.find(h => h.id === openHealthId.value) ?? null)

function onCharacterHealthDelta(delta, health) {
    emit('update-character-health', { healthId: health.id, value: health.value + delta })
    closePicker()
}

// Loadouts are clickable - selecting one resolves and shows its items/perks
// in a detail column to the right, instead of just listing bare names.
const selectedLoadoutId = ref(null)

function toggleLoadout(id) {
    selectedLoadoutId.value = selectedLoadoutId.value === id ? null : id
}

const selectedLoadout = computed(() => props.character?.loadouts?.find(l => l.id === selectedLoadoutId.value) ?? null)
</script>

<template>
    <div
        class="h-full p-3 bg-brand-base text-brand-text font-gothic rounded-xl border-2 border-brand-surface overflow-hidden">

        <template v-if="isAdmin">
            <template v-if="selectedEnemy">
                <div class="flex items-center gap-3 mb-2">
                    <img v-if="selectedEnemy.image" :src="selectedEnemy.image" :alt="selectedEnemy.name"
                        class="w-10 h-10 rounded-full object-cover" />
                    <span class="text-lg font-semibold">{{ selectedEnemy.name }}</span>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    <div class="space-y-2">
                        <div v-for="h in selectedEnemy.health" :key="h.id" class="space-y-1">
                            <ProgressiveBar :value="h.value" :valueMax="h.max" :text="h.name" :colors="h.colors" />
                            <input type="number" :value="h.value" :min="h.min ?? 0" :max="h.max"
                                @change="onHealthInput(h, $event.target.value)"
                                class="w-full p-1 rounded bg-brand-surface text-brand-text border border-brand-subtle text-sm" />
                        </div>
                        <div v-if="!selectedEnemy.health?.length" class="text-sm text-brand-faint">Немає полів здоров'я
                        </div>
                    </div>

                    <div class="space-y-1">
                        <div class="text-sm font-semibold text-brand-faint">Характеристики</div>
                        <div v-for="(v, k) in selectedEnemy.stats" :key="k" class="text-sm">{{ k }}: {{ v }}</div>
                        <div v-if="!selectedEnemy.stats || !Object.keys(selectedEnemy.stats).length"
                            class="text-sm text-brand-faint">—</div>

                        <div class="text-sm font-semibold text-brand-faint mt-2">Перки / предмети</div>
                        <div class="text-sm" v-if="selectedEnemy.perks?.length || selectedEnemy.entities?.length">
                            <span v-for="id in selectedEnemy.perks" :key="id"
                                class="inline-block px-1.5 py-0.5 mr-1 mb-1 bg-brand-surface rounded">{{ perkName(id)
                                }}</span>
                            <span v-for="id in selectedEnemy.entities" :key="id"
                                class="inline-block px-1.5 py-0.5 mr-1 mb-1 bg-brand-surface rounded">{{ entityName(id)
                                }}</span>
                        </div>
                        <div v-else class="text-sm text-brand-faint">—</div>
                    </div>

                    <div>
                        <div class="text-sm font-semibold text-brand-faint mb-1">Нотатки</div>
                        <div class="text-sm whitespace-pre-wrap">{{ selectedEnemy.notes || '—' }}</div>
                    </div>
                </div>
            </template>

            <div v-else class="h-full flex items-center justify-center text-brand-faint">
                Оберіть ворога зверху, щоб побачити та редагувати його стати
            </div>
        </template>

        <template v-else-if="character">

            <div class="grid grid-cols-2 gap-4 h-full">

                <div class="h-full flex flex-col gap-2">
                    <div class="flex gap-10 shrink-0">
                        <div class="flex items-center gap-3">
                            <img v-if="character.image" :src="character.image" :alt="character.name"
                                class="w-10 h-10 rounded-full object-cover" />
                            <span class="text-lg font-semibold">{{ character.name }}</span>
                        </div>

                        <div class="space-y-1">
                            <div class="text-sm font-semibold text-brand-faint">Характеристики</div>
                            <div class="flex gap-2">
                                <div v-for="c in character.characteristics" :key="c.id" class="text-sm">{{ c.name }}: {{
                                    c.value }}</div>
                            </div>
                        </div>
                    </div>

                    <!-- flex-1 min-h-0 bounds this row to whatever height is left
                     in the (fixed-height) panel - the detail panel below is the
                     only part here that can grow arbitrarily long (many items/
                     perks), and without this it would stretch the whole row
                     taller than the panel, pushing/clipping the profiles list
                     out of view entirely instead of just clipping itself. -->
                    <div class="flex-1 min-h-0 flex gap-4 overflow-x-auto auto-hide-scroll pb-1">

                        <div v-for="h in character.health" :key="h.id" class="shrink-0">
                            <div class="p-1 grow cursor-pointer relative" @click="togglePicker(h.id, $event)">
                                <CursorArrowRippleIcon class="w-5 h-5 absolute top-2 right-2 text-brand-accent" />
                                <ProgressiveBar :value="h.value" :valueMax="h.max" :text="h.name" :colors="h.colors" />
                            </div>
                        </div>

                        <div class="shrink-0 space-y-1">
                            <div class="text-sm font-semibold text-brand-faint">Профілі спорядження</div>
                            <div v-for="l in character.loadouts" :key="l.id" @click="toggleLoadout(l.id)"
                                :class="selectedLoadoutId === l.id ? 'text-brand-accent-hover font-semibold' : 'md:hover:text-brand-accent-hover'"
                                class="text-sm md:hover:cursor-pointer">{{ l.name }}</div>
                            <div v-if="!character.loadouts?.length" class="text-sm text-brand-faint">Профілів немає
                            </div>
                        </div>

                    </div>
                </div>

                <div v-if="selectedLoadout"
                    class="h-full overflow-y-auto styled-scroll border-l-2 border-brand-surface pl-4 space-y-1">
                    <div class="text-sm font-semibold text-brand-faint">{{ selectedLoadout.name }}</div>

                    <div class="text-xs text-brand-faint mt-1">Предмети:</div>
                    <div class="flex gap-1.5 overflow-x-auto auto-hide-scroll pb-1">
                        <div v-for="id in selectedLoadout.itemsIds" :key="id"
                            class="shrink-0 w-32 bg-brand-surface rounded p-1.5 text-xs">
                            <div class="font-semibold truncate">{{ entityOf(id)?.name ?? '?' }}</div>
                            <div v-if="entityOf(id)?.description" class="text-brand-faint line-clamp-2">{{
                                entityOf(id).description }}</div>
                        </div>
                        <div v-if="!selectedLoadout.itemsIds?.length" class="text-xs text-brand-faint shrink-0">—</div>
                    </div>

                    <div class="text-xs text-brand-faint mt-2">Перки:</div>
                    <div class="flex gap-1.5 overflow-x-auto auto-hide-scroll pb-1">
                        <div v-for="id in selectedLoadout.perksIds" :key="id"
                            class="shrink-0 w-32 bg-brand-surface rounded p-1.5 text-xs">
                            <div class="font-semibold truncate">{{ perkOf(id)?.name ?? '?' }}</div>
                            <div v-if="perkOf(id)?.description" class="text-brand-faint line-clamp-2">{{
                                perkOf(id).description }}</div>
                        </div>
                        <div v-if="!selectedLoadout.perksIds?.length" class="text-xs text-brand-faint shrink-0">—</div>
                    </div>
                </div>
            </div>

        </template>

        <div v-else class="h-full flex items-center justify-center text-brand-faint">Немає даних</div>
    </div>

</template>
