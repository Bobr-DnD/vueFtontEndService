<script setup>
import { ref, computed, watch } from 'vue'
import ProgressiveBar from '@/components/reusable/ProgressiveBar.vue'
import DeleteButton from '@/components/reusable/Buttons/DeleteButton.vue'
import InventoryCard from '@/components/fight-page components/InventoryCard.vue'

const props = defineProps({
    isAdmin: { type: Boolean, default: false },
    selectedEnemy: { type: Object, default: null }, // GM mode: the enemy picked in the top bar
    character: { type: Object, default: null },      // player mode: their own character
    perks: { type: Array, default: () => [] },        // session.perks catalog, to resolve enemy.perks / loadout perksIds
    entities: { type: Array, default: () => [] },     // session.entities catalog, to resolve enemy.entities / loadout itemsIds
    experienceUpdating: { type: Boolean, default: false } // disables the gain-experience button while a prior click is still in flight
})

const emit = defineEmits(['update-enemy-health', 'update-character-health', 'gain-experience', 'delete-enemy'])

// Full objects (not just the name) for the loadout detail panel, which also
// shows each item/perk's description.
function entityOf(id) {
    return props.entities.find(e => e.id === id) ?? null
}

function perkOf(id) {
    return props.perks.find(p => p.id === id) ?? null
}

// A loadout only references a perk's catalog id - the current rank/level is
// a property of how many times the character actually owns that perk (their
// own perks array can repeat the same id once per rank), not of the catalog
// entry or the loadout reference itself. character.perks always arrives
// populated (full Perk objects, not bare ids), so each entry is compared by
// its own .id rather than assumed to already be one.
function perkLevelLabel(id) {
    const perk = perkOf(id)
    if (!perk?.levels?.length) return ''
    const count = props.character?.perks?.filter(p => (p?.id ?? p) === id).length ?? 0
    const level = perk.levels[count - 1]
    return level ? `Рівень ${count}/${perk.levels.length}: ${level.name}` : ''
}

// One shared health editor for every field, admin-enemy and player-character
// alike (only one of the two is ever rendered by a given instance, so the
// same selection state safely serves both): selecting a bar is just "which
// field is this edit for", nothing is editable until something's selected,
// and the actual value only commits once Approve is pressed.
const selectedHealthId = ref(null)
const draftHealthValue = ref(0)

const healthSubject = computed(() => props.isAdmin ? props.selectedEnemy : props.character)
const selectedHealth = computed(() => healthSubject.value?.health?.find(h => h.id === selectedHealthId.value) ?? null)

function selectHealth(health) {
    if (selectedHealthId.value === health.id) {
        selectedHealthId.value = null
        return
    }
    selectedHealthId.value = health.id
    draftHealthValue.value = health.value
}

function approveHealth() {
    if (!selectedHealth.value) return
    const num = Number(draftHealthValue.value)
    if (Number.isNaN(num)) return
    const clamped = Math.max(selectedHealth.value.min ?? 0, Math.min(selectedHealth.value.max, num))
    emit(props.isAdmin ? 'update-enemy-health' : 'update-character-health', { healthId: selectedHealth.value.id, value: clamped })
    selectedHealthId.value = null
}

// Loadouts are clickable - selecting one resolves and shows its items/perks
// in a detail column to the right, instead of just listing bare names.
const selectedLoadoutId = ref(null)

function toggleLoadout(id) {
    selectedLoadoutId.value = selectedLoadoutId.value === id ? null : id
}

const selectedLoadout = computed(() => props.character?.loadouts?.find(l => l.id === selectedLoadoutId.value) ?? null)

// A character with at least one profile should show its detail right away
// instead of requiring an extra click - only fires on an actual character
// identity change (mount, or whichever character this instance is bound to),
// not on every unrelated field update, and never overrides a selection
// that's already been made.
watch(() => props.character?.id, () => {
    if (selectedLoadoutId.value) return
    selectedLoadoutId.value = props.character?.loadouts?.[0]?.id ?? null
}, { immediate: true })
</script>

<template>
    <div
        class="h-full p-3 bg-brand-base text-brand-text font-gothic rounded-xl border-2 border-brand-surface">

        <template v-if="isAdmin">
            <template v-if="selectedEnemy">

                <div class="grid grid-cols-2 gap-4 h-full">

                    <div class="h-full flex flex-col gap-2">
                        <div class="flex gap-10 shrink-0">
                            <div class="flex items-center gap-3">
                                <img v-if="selectedEnemy.image" :src="selectedEnemy.image" :alt="selectedEnemy.name"
                                    class="w-10 h-10 rounded-full object-cover" />
                                <span class="text-lg font-semibold">{{ selectedEnemy.name }}</span>
                            </div>

                            <div class="space-y-1">
                                <div class="text-sm font-semibold text-brand-faint">Характеристики</div>
                                <div class="flex gap-2">
                                    <div v-for="c in selectedEnemy.characteristics" :key="c.id" class="text-sm">{{
                                        c.name }}: {{ c.value }}</div>
                                </div>
                            </div>

                            <DeleteButton class="ml-auto shrink-0" title="Видалити ворога з бою"
                                @click="emit('delete-enemy')" />
                        </div>

                        <div class="flex-1 p-1 min-h-0 flex gap-4 overflow-x-auto styled-scroll pb-1">
                            <div v-for="h in selectedEnemy.health" :key="h.id" @click="selectHealth(h)"
                                :class="selectedHealthId === h.id ? 'ring-2 ring-brand-accent-hover' : ''"
                                class="shrink-0 p-1 rounded-lg md:hover:cursor-pointer">
                                <ProgressiveBar :value="h.value" :valueMax="h.max" :text="h.name" :colors="h.colors" />
                            </div>
                            <div v-if="!selectedEnemy.health?.length" class="text-sm text-brand-faint self-center">
                                Немає полів здоров'я</div>
                        </div>

                        <div v-if="selectedHealth" class="shrink-0 space-y-1">
                            <div class="text-xs text-brand-faint">Введіть нове значення для «{{ selectedHealth.name
                                }}»:</div>
                            <div class="flex items-center gap-2">
                                <input type="number" v-model.number="draftHealthValue" :min="selectedHealth.min ?? 0"
                                    :max="selectedHealth.max" @keyup.enter="approveHealth"
                                    class="no-arrows w-24 p-1.5 rounded-lg bg-brand-surface text-brand-text border border-brand-subtle text-sm focus:outline-none focus:border-brand-accent-hover" />
                                <button @click="approveHealth"
                                    class="shrink-0 px-3 py-1.5 rounded-lg bg-brand-accent text-brand-text text-sm md:hover:cursor-pointer md:hover:bg-brand-accent-hover">Підтвердити</button>
                            </div>
                        </div>
                    </div>

                    <div class="h-full overflow-y-auto styled-scroll border-l-2 border-brand-surface pl-4 space-y-1">

                        <div class="text-xs text-brand-faint mt-2">Предмети:</div>
                        <div class="flex gap-1.5 overflow-x-auto styled-scroll pb-1">
                            <InventoryCard v-for="id in selectedEnemy.entities" :key="id"
                                :name="entityOf(id)?.name ?? '?'" :description="entityOf(id)?.description ?? ''"
                                :characteristics="entityOf(id)?.characteristics ?? {}" />
                            <div v-if="!selectedEnemy.entities?.length" class="text-xs text-brand-faint shrink-0">—
                            </div>
                        </div>

                        <div class="text-xs text-brand-faint mt-1">Перки:</div>
                        <div class="flex gap-1.5 overflow-x-auto styled-scroll pb-1">
                            <InventoryCard v-for="id in selectedEnemy.perks" :key="id"
                                :name="perkOf(id)?.name ?? '?'" :description="perkOf(id)?.description ?? ''" />
                            <div v-if="!selectedEnemy.perks?.length" class="text-xs text-brand-faint shrink-0">—</div>
                        </div>

                        <div class="text-sm font-semibold text-brand-faint mt-2">Нотатки</div>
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
                    <div class="flex gap-10 shrink-0 overflow-x-auto styled-scroll pb-1">
                        <div class="shrink-0 flex items-center gap-3">
                            <img v-if="character.image" :src="character.image" :alt="character.name"
                                class="w-10 h-10 rounded-full object-cover" />
                            <span class="text-lg font-semibold whitespace-nowrap">{{ character.name }}</span>
                        </div>

                        <div class="shrink-0 space-y-1">
                            <div class="text-sm font-semibold text-brand-faint whitespace-nowrap">Характеристики</div>
                            <div class="flex gap-2">
                                <div v-for="c in character.characteristics" :key="c.id" class="text-sm whitespace-nowrap">{{ c.name }}: {{
                                    c.value }}</div>
                            </div>
                        </div>

                        <div class="ml-auto shrink-0 flex items-center gap-2">
                            <span class="text-sm text-brand-faint whitespace-nowrap">Рівень {{ character.level }} ·
                                {{ character.experience }}/{{ character.experienceToLevelUp }}</span>
                            <button @click="emit('gain-experience')" :disabled="experienceUpdating" :class="experienceUpdating
                                ? 'bg-brand-muted text-brand-faint cursor-not-allowed'
                                : 'bg-brand-accent text-brand-text md:hover:cursor-pointer md:hover:bg-brand-accent-hover'"
                                class="shrink-0 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap">+1
                                досвід</button>
                        </div>
                    </div>

                    <!-- flex-1 min-h-0 bounds this row to whatever height is left
                     in the (fixed-height) panel - the detail panel below is the
                     only part here that can grow arbitrarily long (many items/
                     perks), and without this it would stretch the whole row
                     taller than the panel, pushing/clipping the profiles list
                     out of view entirely instead of just clipping itself. -->
                    <div class="flex-1 p-1 min-h-0 flex gap-4 overflow-x-auto styled-scroll pb-1">

                        <div v-for="h in character.health" :key="h.id" @click="selectHealth(h)"
                            :class="selectedHealthId === h.id ? 'ring-2 ring-brand-accent-hover' : ''"
                            class="shrink-0 p-1 rounded-lg md:hover:cursor-pointer">
                            <ProgressiveBar :value="h.value" :valueMax="h.max" :text="h.name" :colors="h.colors" />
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

                    <div v-if="selectedHealth" class="shrink-0 space-y-1">
                        <div class="text-xs text-brand-faint">Введіть нове значення для «{{ selectedHealth.name }}»:
                        </div>
                        <div class="flex items-center gap-2">
                            <input type="number" v-model.number="draftHealthValue" :min="selectedHealth.min ?? 0"
                                :max="selectedHealth.max" @keyup.enter="approveHealth"
                                class="no-arrows w-24 p-1.5 rounded-lg bg-brand-surface text-brand-text border border-brand-subtle text-sm focus:outline-none focus:border-brand-accent-hover" />
                            <button @click="approveHealth"
                                class="shrink-0 px-3 py-1.5 rounded-lg bg-brand-accent text-brand-text text-sm md:hover:cursor-pointer md:hover:bg-brand-accent-hover">Підтвердити</button>
                        </div>
                    </div>
                </div>

                <div v-if="selectedLoadout"
                    class="h-full overflow-y-auto styled-scroll border-l-2 border-brand-surface pl-4 space-y-1">
                    <div class="text-sm font-semibold text-brand-faint">{{ selectedLoadout.name }}</div>

                    <div class="text-xs text-brand-faint mt-1">Предмети:</div>
                    <div class="flex gap-1.5 overflow-x-auto styled-scroll pb-1">
                        <InventoryCard v-for="id in selectedLoadout.itemsIds" :key="id"
                            :name="entityOf(id)?.name ?? '?'" :description="entityOf(id)?.description ?? ''"
                            :characteristics="entityOf(id)?.characteristics ?? {}" />
                        <div v-if="!selectedLoadout.itemsIds?.length" class="text-xs text-brand-faint shrink-0">—</div>
                    </div>

                    <div class="text-xs text-brand-faint mt-2">Перки:</div>
                    <div class="flex gap-1.5 overflow-x-auto styled-scroll pb-1">
                        <InventoryCard v-for="id in selectedLoadout.perksIds" :key="id"
                            :name="perkOf(id)?.name ?? '?'" :level="perkLevelLabel(id)"
                            :description="perkOf(id)?.description ?? ''" />
                        <div v-if="!selectedLoadout.perksIds?.length" class="text-xs text-brand-faint shrink-0">—</div>
                    </div>
                </div>
            </div>

        </template>

        <div v-else class="h-full flex items-center justify-center text-brand-faint">Немає даних</div>
    </div>

</template>
