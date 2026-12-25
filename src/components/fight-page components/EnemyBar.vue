<script setup>
import { ref, computed } from 'vue'
import { returnIcon } from '@utils/icons'

const props = defineProps({
    enemies: { type: Array, default: () => [] }, // fight.enemies - full, independent embedded copies
    participants: { type: Array, default: () => [] }, // fight.participants
    allCharacters: { type: Array, default: () => [] }, // sessionStore.session.characters, to resolve name/image/health
    fightStatuses: { type: Array, default: () => [] }, // sessionStore.session.fightStatuses catalog
    myCharacterId: { type: String, default: null }, // viewer's own connected character (player mode) - who they're allowed to set a status on
    isAdmin: { type: Boolean, default: false },
    selectedEnemyId: { type: String, default: null }
})

const emit = defineEmits(['select', 'set-status'])

// Admin can set a status on anyone; a player only on their own character -
// never on an enemy, never on someone else's character. Matches the exact
// rule fight:move already enforces for repositioning.
function canSetEnemyStatus() {
    return props.isAdmin
}

function canSetCharacterStatus(participant) {
    return props.isAdmin || participant.character === props.myCharacterId
}

// Statuses stack - the same name can appear more than once in the array -
// so the display groups them into one badge per distinct name with a count,
// icon + "xN" only, no name text (hover still shows it via title).
function groupStatuses(statuses) {
    const counts = new Map()
    for (const name of statuses ?? []) counts.set(name, (counts.get(name) ?? 0) + 1)
    return [...counts.entries()].map(([name, count]) => ({ name, count }))
}

function statusIcon(name) {
    const status = props.fightStatuses.find(s => s.name === name)
    return status ? returnIcon(status.icon).icon : null
}

function removeStatusStack(targetType, targetId, name) {
    emit('set-status', targetType, targetId, name, -1)
}

function onAddStatus(targetType, targetId, event) {
    const name = event.target.value
    event.target.value = ''
    if (!name) return
    emit('set-status', targetType, targetId, name, 1)
}

const FILTERS = [
    { value: 'all', label: 'Всі' },
    { value: 'characters', label: 'Персонажі' },
    { value: 'enemies', label: 'Вороги' }
]
const filter = ref('all')
const showEnemies = computed(() => filter.value !== 'characters')
const showCharacters = computed(() => filter.value !== 'enemies')
const nothingToShow = computed(() => {
    if (filter.value === 'enemies') return !props.enemies.length
    if (filter.value === 'characters') return !props.participants.length
    return !props.enemies.length && !props.participants.length
})

function healthRatio(h) {
    return h.max ? Math.max(0, Math.min(1, h.value / h.max)) : 0
}

function healthColor(h) {
    const ratio = healthRatio(h)
    if (ratio > 0.5) return '#3E5F44'
    if (ratio > 0.25) return '#FABC3F'
    return '#8E1616'
}

function characterOf(participant) {
    return props.allCharacters.find(c => c.id === participant.character)
}

// The viewer's own connected character always shows first, regardless of
// where it falls in fight.participants - everyone else keeps their existing
// relative order. Admin mode has no myCharacterId, so this is a no-op there.
const sortedParticipants = computed(() => {
    if (!props.myCharacterId) return props.participants
    const mine = props.participants.filter(p => p.character === props.myCharacterId)
    const others = props.participants.filter(p => p.character !== props.myCharacterId)
    return [...mine, ...others]
})

// Multiple independent copies of the same catalog enemy can sit in one
// fight now - this is just a disambiguating badge ("#1", "#2") for telling
// them apart, only shown once there's actually more than one with the same
// name.
function enemyNumber(entry) {
    const sameName = props.enemies.filter(e => e.name === entry.name)
    return sameName.length > 1 ? sameName.indexOf(entry) + 1 : null
}
</script>

<template>
    <div
        class="h-full flex flex-col gap-2 p-2 rounded-xl border-2 border-brand-surface bg-brand-base font-gothic">

        <div class="shrink-0 flex justify-center flex-wrap gap-2">
            <slot name="actions" />

            <button v-for="opt in FILTERS" :key="opt.value" @click="filter = opt.value" :class="filter === opt.value
                ? 'bg-brand-accent text-brand-text'
                : 'bg-brand-surface text-brand-faint'"
                class="px-2 py-1.5 rounded-lg text-xs whitespace-nowrap md:hover:cursor-pointer">{{ opt.label
                }}</button>

        </div>

        <div class="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto styled-scroll pr-1">

            <template v-if="showCharacters">
                <div v-for="participant in sortedParticipants" :key="participant.character"
                    :class="participant.character === myCharacterId ? 'border-brand-accent/60' : 'border-brand-surface'"
                    class="shrink-0 w-full p-2 rounded-xl border-2 bg-brand-surface/60 text-brand-text flex flex-col">

                    <div class="flex items-center gap-2 mb-1 shrink-0">
                        <img v-if="characterOf(participant)?.image" :src="characterOf(participant).image"
                            :alt="characterOf(participant)?.name" class="w-8 h-8 rounded-full object-cover" />
                        <span class="font-semibold truncate">{{ characterOf(participant)?.name ?? '?' }}</span>
                    </div>

                    <div class="flex items-center flex-wrap gap-1 shrink-0 mb-1" @click.stop>
                        <button v-for="s in groupStatuses(participant.statuses)" :key="s.name" :title="s.name"
                            :disabled="!canSetCharacterStatus(participant)"
                            @click="removeStatusStack('character', participant.character, s.name)"
                            class="flex items-center gap-0.5 px-1 py-0.5 rounded bg-brand-base border border-brand-subtle text-xs disabled:cursor-default md:hover:cursor-pointer">
                            <component :is="statusIcon(s.name)" class="w-4 h-4" />
                            <span>x{{ s.count }}</span>
                        </button>

                        <select v-if="canSetCharacterStatus(participant)" value=""
                            @change="onAddStatus('character', participant.character, $event)"
                            class="text-xs px-1 py-0.5 rounded bg-brand-base border border-brand-subtle text-brand-text md:hover:cursor-pointer">
                            <option value="" disabled>+ статус</option>
                            <option v-for="s in fightStatuses" :key="s.id" :value="s.name">{{ s.name }}</option>
                        </select>
                    </div>

                    <div class="flex-1 min-h-0 overflow-y-auto styled-scroll space-y-1 pr-1">
                        <div v-for="h in characterOf(participant)?.health ?? []" :key="h.id" class="text-xs">
                            <div class="flex justify-between"><span>{{ h.name }}</span><span>{{ h.value }}/{{ h.max
                                    }}</span></div>
                            <div class="w-full h-2 bg-gray-300 rounded overflow-hidden">
                                <div class="h-full transition-all duration-300"
                                    :style="{ width: `${healthRatio(h) * 100}%`, backgroundColor: healthColor(h) }"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </template>

            <template v-if="showEnemies">
                <div v-for="entry in enemies" :key="entry.id"
                    @click="isAdmin && emit('select', selectedEnemyId === entry.id ? null : entry.id)"
                    :class="[selectedEnemyId === entry.id ? 'border-brand-accent-hover' : 'border-brand-surface', isAdmin && 'md:hover:cursor-pointer']"
                    class="shrink-0 w-full h-fit p-2 rounded-xl border-2 bg-brand-surface text-brand-text flex flex-col">

                    <div class="flex items-center gap-2 mb-1 shrink-0">
                        <img v-if="entry.image" :src="entry.image" :alt="entry.name"
                            class="w-8 h-8 rounded-full object-cover" />
                        <div class="min-w-0 leading-tight">
                            <div class="font-semibold truncate">{{ entry.name ?? '?' }}</div>
                            <div v-if="enemyNumber(entry)" class="text-xs text-brand-faint">#{{ enemyNumber(entry)
                                }}</div>
                        </div>
                    </div>

                    <div class="flex items-center flex-wrap gap-1 shrink-0 mb-1" @click.stop>
                        <button v-for="s in groupStatuses(entry.statuses)" :key="s.name" :title="s.name"
                            :disabled="!canSetEnemyStatus()" @click="removeStatusStack('enemy', entry.id, s.name)"
                            class="flex items-center gap-0.5 px-1 py-0.5 rounded bg-brand-base border border-brand-subtle text-xs disabled:cursor-default md:hover:cursor-pointer">
                            <component :is="statusIcon(s.name)" class="w-4 h-4" />
                            <span>x{{ s.count }}</span>
                        </button>

                        <select v-if="canSetEnemyStatus()" value=""
                            @change="onAddStatus('enemy', entry.id, $event)"
                            class="text-xs px-1 py-0.5 rounded bg-brand-base border border-brand-subtle text-brand-text md:hover:cursor-pointer">
                            <option value="" disabled>+ статус</option>
                            <option v-for="s in fightStatuses" :key="s.id" :value="s.name">{{ s.name }}</option>
                        </select>
                    </div>

                    <div class="flex-1 min-h-0 overflow-y-auto styled-scroll space-y-1 pr-1">
                        <div v-for="h in entry.health ?? []" :key="h.id" class="text-xs">
                            <div class="flex justify-between"><span>{{ h.name }}</span><span>{{ h.value }}/{{ h.max
                                    }}</span></div>
                            <div class="w-full h-2 bg-gray-300 rounded overflow-hidden">
                                <div class="h-full transition-all duration-300"
                                    :style="{ width: `${healthRatio(h) * 100}%`, backgroundColor: healthColor(h) }"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </template>

            <div v-if="nothingToShow" class="text-brand-faint text-sm p-2 self-center">Ще нікого немає</div>
        </div>

    </div>
</template>
