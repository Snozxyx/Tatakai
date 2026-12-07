package app.tatakai.me.player;

import android.content.Context;
import android.opengl.GLES20;

import androidx.media3.common.VideoFrameProcessingException;
import androidx.media3.common.util.GlProgram;
import androidx.media3.common.util.GlUtil;
import androidx.media3.common.util.Size;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BaseGlShaderProgram;
import androidx.media3.effect.GlEffect;
import androidx.media3.effect.GlShaderProgram;

/** A low-cost deblocking pass for the native MediaCodec path. */
@UnstableApi
final class TorrentVideoRestore implements GlEffect {
    @Override public GlShaderProgram toGlShaderProgram(Context context, boolean useHdr) throws VideoFrameProcessingException {
        return new RestoreShader(useHdr);
    }

    private static final class RestoreShader extends BaseGlShaderProgram {
        private static final String VERTEX =
                "attribute vec4 aPosition; varying vec2 vTex;" +
                "void main(){gl_Position=aPosition;vTex=aPosition.xy*0.5+0.5;}";
        private static final String FRAGMENT =
                "precision mediump float; varying vec2 vTex; uniform sampler2D uVideo; uniform vec2 uTexel;" +
                "vec3 blend(vec3 c,vec3 n,float w){float d=length(c-n);return mix(c,n,w*0.30*(1.0-smoothstep(0.025,0.13,d)));}" +
                "void main(){vec4 c=texture2D(uVideo,vTex);vec2 b=mod(vTex/uTexel,8.0);" +
                "vec2 sign=step(b,vec2(1.0))-step(vec2(7.0),b);" +
                "vec3 x=texture2D(uVideo,vTex-vec2(sign.x*uTexel.x,0.0)).rgb;" +
                "vec3 y=texture2D(uVideo,vTex-vec2(0.0,sign.y*uTexel.y)).rgb;" +
                "gl_FragColor=vec4(blend(blend(c.rgb,x,abs(sign.x)),y,abs(sign.y)),c.a);}";
        private final GlProgram program;

        RestoreShader(boolean useHdr) throws VideoFrameProcessingException {
            super(useHdr, 1);
            try {
                program = new GlProgram(VERTEX, FRAGMENT);
                program.setBufferAttribute("aPosition", GlUtil.getNormalizedCoordinateBounds(), 4);
            } catch (GlUtil.GlException error) {
                throw new VideoFrameProcessingException(error);
            }
        }

        @Override public Size configure(int width, int height) {
            program.setFloatsUniform("uTexel", new float[]{1f / width, 1f / height});
            return new Size(width, height);
        }

        @Override public void drawFrame(int texture, long presentationTimeUs) throws VideoFrameProcessingException {
            try {
                program.use();
                program.setSamplerTexIdUniform("uVideo", texture, 0);
                program.bindAttributesAndUniforms();
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
                GlUtil.checkGlError();
            } catch (GlUtil.GlException error) {
                throw new VideoFrameProcessingException(error, presentationTimeUs);
            }
        }

        @Override public void release() throws VideoFrameProcessingException {
            super.release();
            try { program.delete(); }
            catch (GlUtil.GlException error) { throw new VideoFrameProcessingException(error); }
        }
    }
}
