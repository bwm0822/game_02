import fs from 'node:fs'
import path from 'node:path'

const dir = 'public/assets/json';
const geometry = new Set(['☐', '☑', '▸', '▾', '■', '□', '▶', '◀', '✔', '★']);
const segmenter = new Intl.Segmenter();
const emoji = value => [...new Set([...segmenter.segment(value)].map(s => s.segment)
    .filter(s => /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(s) && !geometry.has(s)))];

let count = 0;
function report(where, value, ignored=[])
{
    if(typeof value !== 'string' || !/\p{Extended_Pictographic}|\p{Emoji_Presentation}/u.test(value)) {return;}
    const icons = emoji(value).filter(icon => !ignored.includes(icon));
    if(!icons.length) {return;}
    console.log(`${where}  ${icons.join(' ')}`);
    count++;
}

const hasUiImage = key => fs.existsSync(`public/assets/textures/icons/ui/${key}.png`);
function walk(value, where, parts=[], accept=()=>true)
{
    if(typeof value === 'string' && accept(parts))
    {
        report(where, value);
    }
    else if(value && typeof value === 'object')
    {
        for(const [key, child] of Object.entries(value)) {walk(child, `${where}.${key}`, [...parts, key], accept);}
    }
}

const fields = {
    ability: p => p.at(-1) === 'icon' || p.at(-1) === 'img',
    item: p => p.includes('effects') && p.at(-1) === 'icon',
    role: p => p.includes('effects') && p.at(-1) === 'icon',
    fx: p => p.at(-1) === 'img',
    particle: p => p.at(-1) === 'img',
    ui: () => true,
    local: () => true,
};

for(const [name, accept] of Object.entries(fields))
{
    const file = `${dir}/${name}.json`;
    walk(JSON.parse(fs.readFileSync(file, 'utf8')), file, [], accept);
}

function scanSource(folder)
{
    for(const entry of fs.readdirSync(folder, {withFileTypes:true}))
    {
        const file = path.posix.join(folder, entry.name);
        if(entry.isDirectory()) {scanSource(file); continue;}
        if(!file.endsWith('.js') || file === 'src/ui/uidebuger.js') {continue;}
        let src = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ''));
        if(file === 'src/components/com_stats.js') {src = src.replace(/const LEGACY_EFFECT_ICONS = \{[\s\S]*?\};/, m => m.replace(/[^\n]/g, ''));}
        src.split('\n').forEach((line, i) => {
            const code = line.replace(/\/\/[^\r\n]*/, '');
            if(/\b(?:console\.|dlog\()/.test(code)) {return;}
            if((file === 'src/systems/line.js' || file === 'src/systems/story.js') && /const mark\s*=/.test(code)) {return;}
            const covered = [...code.matchAll(/inlineIcon\([^,]+,\s*'([^']+)',\s*'([^']+)'\)/g)]
                .filter(([, key]) => hasUiImage(key)).map(([, , fallback]) => fallback);
            report(`${file}:${i + 1}`, code, covered);
        });
    }
}

scanSource('src');
console.log(`共 ${count} 處 emoji，供後續替換參考。`);
