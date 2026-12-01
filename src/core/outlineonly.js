// 只畫外圈的外框（圖本身透明）：prefab 標了 outline 的 png 在最上層疊一份複本套這支，框線不會被 depth 高的 png 蓋掉
// fill＞0（prefab hover:"fill"）：圖本身照合成後的剪影塗外框色 × fill（先合成再塗，重疊的片不會疊深）
// 取樣方式同 rexOutline（phaser3-rex-plugins/plugins/shaders/outline/outline-frag.js）
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define highmedp highp
#else
#define highmedp mediump
#endif
precision highmedp float;
uniform sampler2D uMainSampler;
varying vec2 outTexCoord;
uniform vec2 texSize;
uniform float thickness;
uniform vec3 outlineColor;
uniform float fill;
const float DOUBLE_PI = 6.283185307179586;
void main() {
    float self = texture2D(uMainSampler, outTexCoord).a;
    vec2 mag = vec2(thickness/texSize.x, thickness/texSize.y);
    float maxAlpha = 0.;
    for (float angle = 0.; angle < DOUBLE_PI; angle += 0.6283185) {
        maxAlpha = max(maxAlpha, texture2D(uMainSampler, outTexCoord + vec2(mag.x*cos(angle), mag.y*sin(angle))).a);
    }
    float a = maxAlpha * (1. - self) + self * fill;
    gl_FragColor = vec4(outlineColor * a, a);
}
`;

export const OUTLINE_ONLY = 'OutlineOnly';

class OutlineOnlyPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline
{
    constructor(game)
    {
        super({name: OUTLINE_ONLY, game, renderTarget: true, fragShader: FRAG});
        this.thickness = 3;
        this.color = new Phaser.Display.Color(255, 255, 255);
        this.fill = 0;
    }

    setOutline(thickness, color, fill = 0)
    {
        this.thickness = thickness;
        this.color.setFromRGB(Phaser.Display.Color.IntegerToRGB(color));
        this.fill = fill;
        return this;
    }

    onPreRender()
    {
        this.set1f('thickness', this.thickness);
        this.set1f('fill', this.fill);
        this.set3f('outlineColor', this.color.redGL, this.color.greenGL, this.color.blueGL);
        this.set2f('texSize', this.renderer.width, this.renderer.height);
    }
}

export function installOutlineOnly(game)
{
    game.renderer.pipelines?.addPostPipeline(OUTLINE_ONLY, OutlineOnlyPipeline);
}
