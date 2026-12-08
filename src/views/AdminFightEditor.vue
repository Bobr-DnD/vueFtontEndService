<script setup>
import { ref, computed, toRaw } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useSessionStore } from '@/stores/sessionStore';
import { useFightStore } from '@/stores/fightStore';
import { notify } from '@utils/notification';
import { toNewFight, toNewFightEnemy } from '@utils/objects.dto';
import { getCenterTileId } from '@utils/tileGraph';
import useEntityEditor from '@utils/useEntityEditor';

import MasterPageNavigation from '@/components/navigations/MasterPageNavigation.vue';
import Header1 from '@/components/reusable/Titles/Header1.vue';
import Header2 from '@/components/reusable/Titles/Header2.vue';
import SelectorButton from '@/components/reusable/Buttons/SelectorButton.vue';
import AprroveButtonWithText from '@/components/reusable/Buttons/AprroveButtonWithText.vue';
import RejectButtonWithText from '@/components/reusable/Buttons/RejectButtonWithText.vue';
import UnsavedLabel from '@/components/reusable/UnsavedLabel.vue';
import InputTextReactive from '@/components/reusable/Inputs/InputTextReactive.vue';
import ImageEditor from '@/components/reusable/ImageEditor.vue';
import DeleteButton from '@/components/reusable/Buttons/DeleteButton.vue';
import PlusButton from '@/components/reusable/Buttons/PlusButton.vue';
import FightTile from '@/components/admin-page components/Cards/FightTile.vue';
import BattleMap from '@/components/fight-page components/BattleMap.vue';
import SearchInputBlack from '@/components/reusable/SearchInputs/SearchInputBlack.vue';

const route = useRoute();
const router = useRouter();
const sessionId = route.params.sessionId;

const sessionStore = useSessionStore();
const fightStore = useFightStore();

const activeTab = ref('base');
const fights = ref([]);
const isLoading = ref(true);
const enemySearch = ref('');

const tabs = [
    { id: 'base', label: 'Список боїв' },
    { id: 'edit', label: 'Налаштування бою' }
];

function buildNewFight() {
    return { session: sessionId, name: 'Новий бій' };
}

const {
    selected: selectedFight,
    unsavedChanges,
    markDirty,
    buildPatchOps,
    load: loadFight,
    select: selectFight,
    discardChanges
} = useEntityEditor({
    toNew: toNewFight,
    getSourceList: () => fights.value,
    buildNew: buildNewFight,
    afterSelect: (id) => {
        if (id !== 'new') activeTab.value = 'edit';
    }
});

async function fetchFights() {
    isLoading.value = true;
    const [res, err] = await fightStore.listFights();
    isLoading.value = false;
    if (err) return;
    fights.value = res.data;
}

fetchFights();

async function saveFight() {
    const fight = toRaw(selectedFight.value);

    if (fight.id === 'new') {
        // Reaching the edit tab doesn't strictly require having gone through
        // select('new')/buildNewFight() first (e.g. clicking the "Налаштування
        // бою" tab directly on first load just flips activeTab) - so `session`
        // isn't guaranteed to be populated on the draft. It's always correct
        // to stamp it here regardless of how the draft got built.
        fight.session = sessionId;
        const [res, err] = await fightStore.createFight(fight);
        if (err) return;
        await fetchFights();
        loadFight(res.data.id, res.data);
        activeTab.value = 'edit';
        return;
    }

    fightStore.adminUpdate(sessionId, fight.id, buildPatchOps());
    // The socket broadcast (fight:updateNotify) is the source of truth for
    // everyone else; locally we just trust the edit went through and clear
    // the dirty-field tracking so the "unsaved changes" banner goes away.
    notify({ message: 'Зміни надіслано', type: 'success' });
    loadFight(fight.id, fight);
    await fetchFights();
}

async function deleteFight() {
    const confirmDelete = confirm('Видалити цей бій?');
    if (!confirmDelete) return;

    const [, err] = await fightStore.deleteFightById(selectedFight.value.id);
    if (err) return;

    await fetchFights();
    loadFight('new');
    activeTab.value = 'base';
}

function toggleActive() {
    if (selectedFight.value.isActive) {
        fightStore.deactivate(sessionId, selectedFight.value.id);
    } else {
        fightStore.setActive(sessionId, selectedFight.value.id);
    }
    setTimeout(fetchFights, 300);
}

function openLiveView() {
    router.push(`/admin/${sessionId}/fight/${selectedFight.value.id}/live`);
}

// Enemies - adding one copies the catalog enemy's current data straight
// into the fight as an independent entry (own position, own health, own
// everything from then on) - editing it here never touches the catalog, and
// the same catalog enemy can be added repeatedly, each a separate copy, not
// a single stacked/shared instance.

const filteredAvailableEnemies = computed(() => {
    const query = enemySearch.value.trim().toLowerCase();
    return (sessionStore.session.enemies ?? [])
        .filter(e => !query || e.name?.toLowerCase().includes(query));
});

function addEnemyToFight(enemyId) {
    const template = sessionStore.session.enemies.find(e => e.id === enemyId);
    if (!template) return;

    // Without an initial tileId the token has nowhere to render (BattleMap
    // hides any token with no position) - defaulting to the overlay's center
    // tile, same as a character gets on first joining the fight, means a
    // freshly-added enemy is immediately visible and can just be dragged
    // from there instead of being invisible until someone first "moves" it.
    const entry = toNewFightEnemy({
        ...toRaw(template),
        position: { tileId: getCenterTileId(selectedFight.value.overlay) }
    });
    selectedFight.value.enemies.push(entry);
    markDirty('enemies');
}

function removeEnemyFromFight(entryId) {
    selectedFight.value.enemies = selectedFight.value.enemies.filter(e => e.id !== entryId);
    markDirty('enemies');
}

// Multiple independent copies of the same catalog enemy can sit in one
// fight now - this is just a disambiguating badge ("Goblin #1", "Goblin
// #2") for telling them apart, only shown once there's actually more than
// one with the same name.
function enemyNumber(entries, entry) {
    const sameName = entries.filter(e => e.name === entry.name);
    return sameName.length > 1 ? sameName.indexOf(entry) + 1 : null;
}
</script>

<template>

    <MasterPageNavigation />

    <section v-if="!isLoading" class="p-2 grid grid-cols-[25%_1fr] gap-2 items-start justify-start overflow-hidden font-gothic">

        <section class="p-2 w-full h-full font-gothic overflow-y-auto space-y-2">

            <div class="w-full flex flex-col gap-2">
                <SelectorButton class="w-full" v-for="tab in tabs" :key="tab.id" @click="activeTab = tab.id"
                    :id="tab.id" :label="tab.label" :active="activeTab === tab.id" />
            </div>

            <div v-if="activeTab === 'edit'" class="w-full flex flex-col gap-2">
                <AprroveButtonWithText @click="saveFight" text="Зберегти зміни"
                    :class="[!unsavedChanges && 'pointer-events-none opacity-50']" class="w-full" />

                <RejectButtonWithText @click="discardChanges" text="Відмінити зміни"
                    :class="[!unsavedChanges && 'pointer-events-none opacity-50']" class="w-full" />

                <AprroveButtonWithText v-if="selectedFight.id !== 'new' && !selectedFight.isActive" @click="toggleActive"
                    text="Зробити активним" class="w-full" />
                <RejectButtonWithText v-if="selectedFight.id !== 'new' && selectedFight.isActive" @click="toggleActive"
                    text="Деактивувати" class="w-full" />

                <AprroveButtonWithText v-if="selectedFight.id !== 'new'" @click="openLiveView" text="Відкрити карту бою"
                    class="w-full" />

                <RejectButtonWithText v-if="selectedFight.id !== 'new'" @click="deleteFight" text="Видалити бій"
                    class="w-full" />

                <UnsavedLabel v-if="unsavedChanges" class="w-full" />
            </div>
        </section>

        <section v-if="activeTab === 'base'" class="space-y-2 h-full overflow-y-auto">

            <Header1 label="Бої сесії" class="text-center" />

            <div class="grid grid-cols-4 gap-4 p-2">
                <div @click="selectFight('new')"
                    :class="selectedFight.id === 'new' && 'outline outline-4 outline-offset-[-1px] outline-brand-accent'"
                    class="border-8 border-brand-base bg-brand-base rounded-2xl flex justify-center items-center hover:cursor-pointer">
                    <PlusButton class="w-full h-full" />
                </div>

                <FightTile v-for="fight in fights" @click="selectFight(fight.id)" :key="fight.id"
                    :class="selectedFight.id === fight.id && 'outline outline-4 outline-offset-[-1px] outline-brand-accent'"
                    :fight="fight" />
            </div>
        </section>

        <section v-if="activeTab === 'edit'" class="h-full overflow-y-auto space-y-4">

            <section class="m-4 grid grid-cols-4 gap-2 items-start">

                <InputTextReactive class="col-span-3" placeholder="Назва бою" fieldName="FightName" type="text"
                    :important="true" v-model:inputValue="selectedFight.name" @update:inputValue="markDirty('name')" />

                <ImageEditor class="col-span-full" label="Фон карти" v-model:image="selectedFight.background.image"
                    @update:image="markDirty('background')" />
            </section>

            <section class="m-4 grid grid-cols-4 gap-2 items-start">
                <Header1 label="Оверлей руху" class="col-span-full" />

                <div class="col-span-full flex gap-2">
                    <SelectorButton id="grid" label="Квадрати" :active="selectedFight.overlay.type === 'grid'"
                        @click="selectedFight.overlay.type = 'grid'; markDirty('overlay')" />
                    <SelectorButton id="radial" label="Кругова зона" :active="selectedFight.overlay.type === 'radial'"
                        @click="selectedFight.overlay.type = 'radial'; markDirty('overlay')" />
                </div>

                <template v-if="selectedFight.overlay.type === 'grid'">
                    <InputTextReactive fieldName="GridCols" placeholder="Стовпці" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.cols" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="GridRows" placeholder="Рядки" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.rows" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="GridX" placeholder="Зсув X (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.x" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="GridY" placeholder="Зсув Y (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.y" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="GridW" placeholder="Ширина (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.w" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="GridH" placeholder="Висота (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.grid.h" @update:inputValue="markDirty('overlay')" />
                </template>

                <template v-else>
                    <InputTextReactive fieldName="RadialCx" placeholder="Центр X (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.radial.cx" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="RadialCy" placeholder="Центр Y (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.radial.cy" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="RadialRings" placeholder="Кільця" type="number"
                        v-model:inputValue="selectedFight.overlay.radial.rings" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="RadialSectors" placeholder="Секторів у кільці" type="number"
                        v-model:inputValue="selectedFight.overlay.radial.sectorsPerRing" @update:inputValue="markDirty('overlay')" />
                    <InputTextReactive fieldName="RadialMaxRadius" placeholder="Радіус (%)" type="number"
                        v-model:inputValue="selectedFight.overlay.radial.maxRadius" @update:inputValue="markDirty('overlay')" />
                </template>

                <div class="col-span-full space-y-1">
                    <Header2 label="Попередній перегляд карти" />
                    <!-- The live fight view gives BattleMap the whole remaining
                     viewport height (tall, close to square on most screens) -
                     letting this preview stretch to the full edit-panel width
                     at a fixed 420px height instead made it render far wider/
                     shorter than players will ever actually see it. Bounding it
                     to the same aspect ratio keeps the preview honest. -->
                    <div class="max-w-3xl mx-auto aspect-video">
                        <BattleMap :fight="selectedFight" :characters="sessionStore.session.characters"
                            :fightStatuses="sessionStore.session.fightStatuses" :canMoveToken="() => false"
                            :movementEnabled="true" />
                    </div>
                </div>
            </section>

            <section class="m-4 space-y-2">
                <div class="flex items-center justify-between gap-2">
                    <Header1 label="Вороги" />
                    <AprroveButtonWithText text="Керувати ворогами" @click="router.push(`/admin/${sessionId}/enemies`)" />
                </div>

                <div class="grid grid-cols-1 gap-2">
                    <div v-for="entry in selectedFight.enemies" :key="entry.id"
                        class="flex items-center justify-between gap-2 rounded-xl border-2 border-brand-subtle p-3">
                        <div>
                            <div class="text-lg font-semibold">
                                {{ entry.name }}
                                <span v-if="enemyNumber(selectedFight.enemies, entry)"
                                    class="text-sm text-brand-faint">#{{ enemyNumber(selectedFight.enemies, entry)
                                    }}</span>
                            </div>
                            <div class="flex flex-wrap gap-x-3 text-xs text-brand-faint">
                                <span v-for="h in entry.health" :key="h.id">{{ h.name }}: {{ h.value }}/{{ h.max
                                    }}</span>
                                <span v-if="!entry.health?.length">Немає полів здоров'я</span>
                            </div>
                        </div>
                        <DeleteButton class="bg-brand-accent" @click="removeEnemyFromFight(entry.id)" />
                    </div>
                    <Header1 v-if="!selectedFight.enemies.length" class="text-brand-faint text-center"
                        label="Ще немає ворогів у бою" />
                </div>

                <Header2 label="Додати ворога до бою" />
                <SearchInputBlack v-model:searchQuery="enemySearch" />

                <div class="flex gap-2">
                    <div v-for="enemy in filteredAvailableEnemies" :key="enemy.id" @click="addEnemyToFight(enemy.id)"
                        class="flex items-center gap-2 rounded-xl border-2 border-brand-subtle p-2 md:hover:cursor-pointer md:hover:border-brand-accent-hover">
                        <img v-if="enemy.image" :src="enemy.image" :alt="enemy.name"
                            class="w-8 h-8 rounded-full object-cover" />
                        <span>{{ enemy.name }}</span>
                    </div>
                    <Header1 v-if="!filteredAvailableEnemies.length" class="col-span-2 text-brand-faint text-center"
                        label="Немає ворогів для додавання" />
                </div>
            </section>

        </section>
    </section>

    <div v-if="isLoading" class="text-center py-6">
        <Header1 label="Завантаження..." />
    </div>

</template>
