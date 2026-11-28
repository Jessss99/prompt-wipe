import { promptManager } from '../../../openai.js';
import { callGenericPopup, POPUP_TYPE } from '../../../popup.js';

const html = `
<div id="prompt_wipe_settings">
    <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>Prompt Wipe</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <div class="pw-row">
                <label for="pw_scope">대상</label>
                <select id="pw_scope">
                    <option value="all">전체 프롬프트</option>
                    <option value="enabled">켜진 토글만</option>
                    <option value="disabled">꺼진 토글만</option>
                </select>
            </div>
            <label class="checkbox_label pw-row">
                <input id="pw_backup" type="checkbox" checked>
                <span>실행 전 백업(JSON) 다운로드</span>
            </label>
            <div class="pw-buttons">
                <div id="pw_clear" class="menu_button">
                    <i class="fa-solid fa-eraser"></i> 내용만 비우기
                </div>
                <div id="pw_delete" class="menu_button pw-danger">
                    <i class="fa-solid fa-trash"></i> 커스텀 프롬프트 삭제
                </div>
            </div>
            <div class="pw-hint">
                내용만 비우기: 토글은 남기고 텍스트만 지움 (마커 제외)<br>
                삭제: 직접 만든 프롬프트를 목록에서 제거 (Main·NSFW·Jailbreak 등 기본 항목과 마커는 유지)<br>
                프리셋 파일에 반영하려면 끝나고 프리셋 저장(업데이트) 눌러줘
            </div>
        </div>
    </div>
</div>`;

function getManager() {
    if (!promptManager || !promptManager.serviceSettings || !Array.isArray(promptManager.serviceSettings.prompts)) {
        toastr.error('프롬프트 매니저를 못 찾았어요. Chat Completion API에서만 동작해요.');
        return null;
    }
    return promptManager;
}

function getTargets(m, scope) {
    const prompts = m.serviceSettings.prompts;
    if (scope === 'all') return prompts.slice();

    const order = m.getPromptOrderForCharacter(m.activeCharacter) || [];
    const wantEnabled = scope === 'enabled';
    const ids = new Set(order.filter(e => !!e.enabled === wantEnabled).map(e => e.identifier));
    return prompts.filter(p => ids.has(p.identifier));
}

function canDelete(m, p) {
    if (typeof m.isPromptDeletionAllowed === 'function') return m.isPromptDeletionAllowed(p) === true;
    return p.system_prompt !== true && !p.marker;
}

function downloadBackup(m) {
    const data = {
        prompts: m.serviceSettings.prompts,
        prompt_order: m.serviceSettings.prompt_order,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `prompt-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function commit(m) {
    m.render();
    await m.saveServiceSettings();
}

async function run(mode) {
    const m = getManager();
    if (!m) return;

    const scope = String($('#pw_scope').val());
    let targets = getTargets(m, scope);
    targets = mode === 'clear'
        ? targets.filter(p => !p.marker)
        : targets.filter(p => canDelete(m, p));

    if (!targets.length) {
        toastr.info('해당하는 프롬프트가 없어요.');
        return;
    }

    const verb = mode === 'clear' ? '내용을 비울까요' : '삭제할까요';
    const names = targets.slice(0, 8).map(p => `• ${p.name || p.identifier}`).join('<br>');
    const more = targets.length > 8 ? `<br>…외 ${targets.length - 8}개` : '';
    const ok = await callGenericPopup(
        `<b>${targets.length}개 프롬프트의 ${verb}?</b><br><br><small>${names}${more}</small>`,
        POPUP_TYPE.CONFIRM,
    );
    if (!ok) return;

    if ($('#pw_backup').prop('checked')) downloadBackup(m);

    if (mode === 'clear') {
        targets.forEach(p => { p.content = ''; });
    } else {
        const ids = new Set(targets.map(p => p.identifier));
        m.serviceSettings.prompts = m.serviceSettings.prompts.filter(p => !ids.has(p.identifier));
        for (const entry of m.serviceSettings.prompt_order || []) {
            if (Array.isArray(entry.order)) {
                entry.order = entry.order.filter(e => !ids.has(e.identifier));
            }
        }
    }

    await commit(m);
    toastr.success(mode === 'clear' ? `${targets.length}개 비움` : `${targets.length}개 삭제`);
}

jQuery(() => {
    $('#extensions_settings2').append(html);
    $('#pw_clear').on('click', () => run('clear'));
    $('#pw_delete').on('click', () => run('delete'));
});
