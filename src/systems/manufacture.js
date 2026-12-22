export const FUEL_SLOT = 6;
export const OUTPUT_SLOT = 7;

export function stationState(now)
{
    return {materials:[], fuel:null, burn:0, burnId:null, output:null, job:null, at:now};
}

export function beginManufacture(state, fuels)
{
    const job = state.job;
    if(!job) {return false;}
    if(fuels && state.burn <= 0)
    {
        const fuel = state.fuel;
        const duration = fuels[fuel?.id];
        if(!fuel?.count || !(duration > 0)) {return false;}
        state.burn = duration;
        state.burnId = fuel.id;
        if(--fuel.count === 0) {state.fuel = null;}
    }
    if(job.left === 0)
    {
        for(const material of state.materials)
        {
            if(material) {material.count -= job.in[material.id];}
        }
        state.materials = state.materials.map(it=>it?.count > 0 ? it : null);
        job.left = job.time;
    }
    return true;
}

export function advanceManufacture(state, now, fuels)
{
    let minutes = Math.max(0, now - state.at);
    state.at = now;
    const job = state.job;
    if(!job) {return;}

    while(minutes > 0 && job.done < job.total)
    {
        if(!beginManufacture(state, fuels)) {break;}

        const step = Math.min(minutes, job.left, fuels ? state.burn : Infinity);
        minutes -= step;
        job.left -= step;
        if(fuels) {state.burn -= step;}
        if(state.burn <= 0) {state.burnId = null;}
        if(job.left === 0)
        {
            state.output ??= {id:job.out.id, count:0};
            state.output.count += job.out.n;
            job.done++;
        }
    }

    if(job.done === job.total)
    {
        state.job = null;
        state.materials = [];
    }
}
