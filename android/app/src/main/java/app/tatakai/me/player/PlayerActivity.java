package app.tatakai.me.player;

import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.net.Uri;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.Rational;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;

import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.VideoSize;
import androidx.media3.session.MediaSession;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.DefaultTimeBar;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Full-screen hardware-accelerated torrent player. */
public class PlayerActivity extends AppCompatActivity {
    private static final String TAG = "TatakaiPlayer";
    static final String EXTRA_URL = "url";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_CINEMA = "cinemaPresentation";
    static final String EXTRA_START_POSITION_MS = "startPositionMs";
    static final String EXTRA_INTRO_START_MS = "introStartMs";
    static final String EXTRA_INTRO_END_MS = "introEndMs";
    static final String EXTRA_OUTRO_START_MS = "outroStartMs";
    static final String EXTRA_OUTRO_END_MS = "outroEndMs";
    static final String EXTRA_SUBTITLES = "subtitles";
    static final String EXTRA_HEADERS = "headers";
    static final String EXTRA_PREFERRED_AUDIO_LANGUAGE = "preferredAudioLanguage";
    static final String EXTRA_PREFERRED_SUBTITLE_LANGUAGE = "preferredSubtitleLanguage";
    static final String EXTRA_SUBTITLES_ENABLED = "subtitlesEnabled";

    // Weak bridge back to the plugin so progress/ended/closed events can cross
    // from this Activity without keeping a destroyed Activity (or its ExoPlayer
    // and surface) alive. A previous strong static reference leaked the whole
    // player screen across episode changes.
    @Nullable private static volatile WeakReference<PlayerActivity> activeActivityRef;
    private final Handler handler = new Handler(Looper.getMainLooper());
    protected ExoPlayer player;
    protected PlayerView playerView;
    private AssSubtitleView assSubtitleView;
    private MediaSession mediaSession;
    private LinearLayout floatingActions;
    private FrameLayout compactContainer;
    private PlayerView compactView;
    private boolean videoRestore;
    private int renderedFrames;
    private int droppedFrames;
    private java.io.File extractedBitmap;
    protected Button skipButton;
    private long introStartMs = -1L;
    private long introEndMs = -1L;
    private long outroStartMs = -1L;
    private long outroEndMs = -1L;
    private boolean completed = false;
    private boolean closingEventSent = false;
    /** Torrent range waits can take many seconds; bound how many times we retry before surfacing an error. */
    private int errorRecoveries = 0;
    private static final int MAX_ERROR_RECOVERIES = 2;

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (player == null) return;
            emitProgress();
            updateSkipButton();
            checkRestorationBudget();
            handler.postDelayed(this, 2000L);
        }
    };

    public static void closeActive() {
        WeakReference<PlayerActivity> ref = activeActivityRef;
        PlayerActivity current = ref == null ? null : ref.get();
        if (current != null) current.runOnUiThread(current::finish);
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeActivityRef = new WeakReference<>(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(isTvPlayer() ? ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);

        String url = getIntent().getStringExtra(EXTRA_URL);
        if (url == null || url.trim().isEmpty()) {
            finish();
            return;
        }

        introStartMs = getIntent().getLongExtra(EXTRA_INTRO_START_MS, -1L);
        introEndMs = getIntent().getLongExtra(EXTRA_INTRO_END_MS, -1L);
        outroStartMs = getIntent().getLongExtra(EXTRA_OUTRO_START_MS, -1L);
        outroEndMs = getIntent().getLongExtra(EXTRA_OUTRO_END_MS, -1L);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        playerView = new PlayerView(this);
        playerView.setUseController(true);
        playerView.setControllerAutoShow(true);
        playerView.setKeepContentOnPlayerReset(true);
        // PlayerView hides its dedicated subtitle selector by default. Expose
        // it so embedded MKV text tracks and supplied sidecars can be selected;
        // multi-audio choices remain available in the adjacent settings menu.
        playerView.setShowSubtitleButton(true);
        root.addView(playerView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ));

        assSubtitleView = new AssSubtitleView(this);
        if (playerView.getOverlayFrameLayout() != null) playerView.getOverlayFrameLayout().addView(assSubtitleView, new FrameLayout.LayoutParams(-1,-1));

        skipButton = new Button(this);
        if (!isTvPlayer() && getIntent().getBooleanExtra(EXTRA_CINEMA, false)) {
            styleCinemaControls();
        }
        skipButton.setVisibility(View.GONE);
        skipButton.setOnClickListener(view -> {
            if (player == null) return;
            if (isInWindow(introStartMs, introEndMs)) player.seekTo(introEndMs);
            else if (isInWindow(outroStartMs, outroEndMs)) player.seekTo(outroEndMs);
        });
        FrameLayout.LayoutParams skipLayout = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.END | Gravity.BOTTOM
        );
        skipLayout.setMargins(0, 0, 32, 96);
        root.addView(skipButton, skipLayout);
        if (!isTvPlayer()) {
            floatingActions = new LinearLayout(this);
            Button mini = new Button(this);
            mini.setText("Miniplayer");
            mini.setOnClickListener(view -> showCompactPlayer());
            floatingActions.addView(mini);
            Button subtitles = new Button(this);
            subtitles.setText("Subtitles");
            subtitles.setOnClickListener(view -> new androidx.appcompat.app.AlertDialog.Builder(this)
                    .setTitle("Subtitles").setItems(new String[]{"Add subtitle files", "Embedded bitmap tracks", "Use player tracks"}, (dialog, selection) -> {
                        if (selection == 0) pickSubtitleFiles();
                        else if (selection == 1) chooseEmbeddedBitmap();
                        else if (player != null && assSubtitleView != null) {
                            assSubtitleView.usePlayerTracks();
                            player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false).build());
                        }
                    }).show());
            floatingActions.addView(subtitles);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getPackageManager().hasSystemFeature("android.software.picture_in_picture")) {
                Button pip = new Button(this);
                pip.setText("PiP");
                pip.setContentDescription("Picture in Picture");
                pip.setOnClickListener(view -> enterPlayerPiP());
                floatingActions.addView(pip);
            }
            FrameLayout.LayoutParams actions = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END);
            root.addView(floatingActions, actions);
        }
        setContentView(root);

        try {
            DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                .setAllowCrossProtocolRedirects(true);
            Map<String, String> requestHeaders = readRequestHeaders();
            if (!requestHeaders.isEmpty()) httpFactory.setDefaultRequestProperties(requestHeaders);
            DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);
            DefaultMediaSourceFactory mediaSourceFactory = new DefaultMediaSourceFactory(dataSourceFactory);
            mediaSourceFactory.experimentalParseSubtitlesDuringExtraction(false);
            // Torrent streams start with almost no buffered data on slow swarms.
            // The default 50s min-buffer keeps the spinner up for a long time, so
            // the minimum stays lean for a fast first frame. The rebuffer targets
            // are wider than the old 1.5s/2s pair: with a lean buffer, a 1.5s
            // rebuffer threshold made playback visibly stutter the moment the
            // swarm hiccuped, which read as "the video froze" even though the
            // stream was simply downloading.
            // Embedded MKV audio/subtitle tracks are parsed from the same source,
            // so a lean buffer also exposes them sooner in the track selector.
            DefaultLoadControl fastStartLoadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(10000, 30000, 2500, 5000)
                .setTargetBufferBytes(-1)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();
            player = new ExoPlayer.Builder(this, new AssRenderersFactory(this,assSubtitleView))
                .setMediaSourceFactory(mediaSourceFactory)
                .setLoadControl(fastStartLoadControl)
                .build();

            TrackSelectionParameters.Builder trackParameters = player.getTrackSelectionParameters().buildUpon();
            String preferredAudio = getIntent().getStringExtra(EXTRA_PREFERRED_AUDIO_LANGUAGE);
            if (preferredAudio != null && !preferredAudio.trim().isEmpty()) {
                trackParameters.setPreferredAudioLanguage(preferredAudio.trim());
            }
            boolean subtitlesEnabled = getIntent().getBooleanExtra(EXTRA_SUBTITLES_ENABLED, true);
            trackParameters.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !subtitlesEnabled);
            if (subtitlesEnabled) {
                String preferredSubtitle = getIntent().getStringExtra(EXTRA_PREFERRED_SUBTITLE_LANGUAGE);
                if (preferredSubtitle != null && !preferredSubtitle.trim().isEmpty()) {
                    String wanted = preferredSubtitle.trim();
                    String base = wanted.split("-", 2)[0];
                    trackParameters.setPreferredTextLanguages(wanted, base, "en");
                }
                // Many release groups omit the language tag on embedded ASS
                // tracks; pick that track instead of silently disabling text.
                trackParameters.setSelectUndeterminedTextLanguage(true);
            }
            player.setTrackSelectionParameters(trackParameters.build());
        } catch (Exception error) {
            JSObject event = new JSObject();
            event.put("positionMs", 0L);
            event.put("durationMs", 0L);
            event.put("completed", false);
            event.put("message", "Unable to start the native player on this device.");
            NativePlayerPlugin.emit("playerError", event);
            finish();
            return;
        }
        player.addListener(new Player.Listener() {
            @Override public void onIsPlayingChanged(boolean playing) { updatePiPParams(); }
            @Override public void onVideoSizeChanged(VideoSize size) { updatePiPParams(); }
            @Override public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) {
                    completed = true;
                    emitProgress();
                    NativePlayerPlugin.emit("playerEnded", payload());
                    // The React watch page receives playerEnded and advances to
                    // the next episode when enabled. Do not leave this Activity
                    // on top of that new page.
                    handler.postDelayed(PlayerActivity.this::finish, 100L);
                }
            }

            @Override public void onPlayerError(PlaybackException error) {
                if (videoRestore) {
                    disableRestoration();
                    player.prepare();
                    return;
                }
                // Torrent data behind the loopback range server often needs another
                // second or two of download time; the first network error is
                // routinely transient. Recover with the same retry semantics
                // ExoPlayer gives desktop's HTTP playback, and only then give up.
                if (errorRecoveries < MAX_ERROR_RECOVERIES) {
                    errorRecoveries += 1;
                    String detail = error.getMessage() == null ? "stream interrupted" : error.getMessage();
                    Log.w(TAG, "Playback error (recovery " + errorRecoveries + "/" + MAX_ERROR_RECOVERIES + "): " + detail);
                    emitProgress();
                    handler.postDelayed(() -> {
                        if (player == null) return;
                        try {
                            player.seekToDefaultPosition();
                            player.prepare();
                            player.play();
                        } catch (Exception ignored) {
                            // prepare() on a dead source throws; onPlayerError reports it.
                        }
                    }, 1000L * errorRecoveries);
                    return;
                }
                JSObject event = payload();
                event.put("message", error.getMessage() == null ? "Unable to play this torrent file." : error.getMessage());
                NativePlayerPlugin.emit("playerError", event);
            }
        });
        assSubtitleView.attach(player,playerView);
        assSubtitleView.configurePreferences(getIntent().getStringExtra("subtitlePreferences"));
        final AssSubtitleView fontTarget = assSubtitleView;
        fontTarget.configureFontSource(url,readRequestHeaders());
        try { org.json.JSONArray supplied = new org.json.JSONArray(getIntent().getStringExtra("assFonts")); java.util.List<String> fonts = new java.util.ArrayList<>(); for(int i=0;i<supplied.length();i++) if(supplied.optString(i).startsWith("data:font/")) fonts.add(supplied.optString(i)); fontTarget.addFonts(fonts); } catch(Exception ignored) { }
        playerView.setPlayer(player);
        configurePlayer();
        if (!isTvPlayer()) mediaSession = new MediaSession.Builder(this, player).setId("tatakai-" + java.util.UUID.randomUUID())
            .setCallback(new MediaSession.Callback() {
                @Override public boolean onMediaButtonEvent(MediaSession session, MediaSession.ControllerInfo controller, Intent intent) {
                    android.view.KeyEvent key = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                    if (key == null || key.getAction() != android.view.KeyEvent.ACTION_DOWN || key.getRepeatCount() != 0) return false;
                    if (!getIntent().getBooleanExtra("canBrowseQueue", false)) return false;
                    if (key.getKeyCode() == android.view.KeyEvent.KEYCODE_MEDIA_NEXT) {
                        NativePlayerPlugin.emit("playerNextRequested", payload());
                        return true;
                    }
                    if (key.getKeyCode() == android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS) {
                        NativePlayerPlugin.emit("playerPreviousRequested", payload());
                        return true;
                    }
                    return false;
                }
            }).build();
        if (getIntent().getBooleanExtra("restoreVideo", false)) {
            try {
                player.setVideoEffects(java.util.Collections.singletonList(new TorrentVideoRestore()));
                videoRestore = true;
            } catch (RuntimeException ignored) { }
        }

        MediaItem mediaItem;
        try {
            MediaItem.Builder item = new MediaItem.Builder().setUri(url);
            MediaMetadata.Builder metadata = new MediaMetadata.Builder().setTitle(getIntent().getStringExtra(EXTRA_TITLE));
            String artwork = getIntent().getStringExtra("artwork");
            if (artwork != null && (artwork.startsWith("https://") || artwork.startsWith("http://"))) metadata.setArtworkUri(Uri.parse(artwork));
            item.setMediaMetadata(metadata.build());
            String mimeType = getIntent().getStringExtra("mimeType");
            if (mimeType != null && !mimeType.isEmpty()) item.setMimeType(mimeType);
            List<MediaItem.SubtitleConfiguration> subtitles = readSubtitles();
            if (!subtitles.isEmpty()) item.setSubtitleConfigurations(subtitles);
            mediaItem = item.build();
        } catch (Exception error) {
            JSObject event = new JSObject();
            event.put("positionMs", 0L);
            event.put("durationMs", 0L);
            event.put("completed", false);
            event.put("message", "Unable to play this torrent file.");
            NativePlayerPlugin.emit("playerError", event);
            finish();
            return;
        }
        player.setMediaItem(mediaItem);
        long startPositionMs = Math.max(0L, getIntent().getLongExtra(EXTRA_START_POSITION_MS, 0L));
        if (startPositionMs > 0L) player.seekTo(startPositionMs);
        player.prepare();
        if (shouldAutoPlay()) player.play();
        handler.post(ticker);
    }

    private List<MediaItem.SubtitleConfiguration> readSubtitles() {
        List<MediaItem.SubtitleConfiguration> result = new ArrayList<>();
        try {
            String extra = getIntent().getStringExtra(EXTRA_SUBTITLES);
            if (extra == null || extra.trim().isEmpty()) return result;
            JSArray raw = new JSArray(extra);
            for (int index = 0; index < raw.length(); index++) {
                JSONObject track = raw.optJSONObject(index);
                if (track == null) continue;
                String url = track.optString("url", "").trim();
                if (url.isEmpty()) continue;
                MediaItem.SubtitleConfiguration.Builder subtitle = new MediaItem.SubtitleConfiguration.Builder(android.net.Uri.parse(url));
                // Media3 treats the sidecar MIME type as required: without it
                // the track cannot be decoded and may fail the whole item, so
                // always set one — prefer the JS-inferred value, fall back to
                // the URL extension, then to WebVTT as a safe default.
                String mime = track.optString("mime", "").trim();
                if (mime.isEmpty()) mime = inferSubtitleMime(url);
                subtitle.setMimeType(mime);
                String language = track.optString("lang", "").trim();
                if (!language.isEmpty()) subtitle.setLanguage(language);
                String label = track.optString("label", "").trim();
                if (!label.isEmpty()) subtitle.setLabel(label);
                // Only the first sidecar is the default; marking every track
                // default leaves selection undefined and can render several
                // tracks at once.
                if (result.isEmpty()) subtitle.setSelectionFlags(C.SELECTION_FLAG_DEFAULT);
                result.add(subtitle.build());
            }
        } catch (Exception ignored) {
            // Embedded subtitle tracks remain available even if a remote sidecar is malformed.
        }
        return result;
    }

    private Map<String, String> readRequestHeaders() {
        Map<String, String> result = new HashMap<>();
        try {
            String extra = getIntent().getStringExtra(EXTRA_HEADERS);
            if (extra == null || extra.trim().isEmpty()) return result;
            JSONObject raw = new JSONObject(extra);
            Iterator<String> keys = raw.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                String value = raw.optString(key, "").trim();
                if (!key.trim().isEmpty() && !value.isEmpty()) result.put(key, value);
            }
        } catch (Exception ignored) {
            // Embedded tracks and the loopback torrent stream still work when
            // optional sidecar request headers are malformed.
        }
        return result;
    }

    private static String inferSubtitleMime(String url) {
        String clean = url.split("\\?", 2)[0].toLowerCase(Locale.US);
        if (clean.endsWith(".vtt")) return "text/vtt";
        if (clean.endsWith(".srt")) return "application/x-subrip";
        if (clean.endsWith(".ass") || clean.endsWith(".ssa")) return "text/x-ssa";
        return "text/vtt";
    }

    private void styleCinemaControls() {
        View progress = playerView.findViewById(androidx.media3.ui.R.id.exo_progress);
        if (progress instanceof DefaultTimeBar) {
            DefaultTimeBar timeBar = (DefaultTimeBar) progress;
            timeBar.setPlayedColor(Color.WHITE);
            timeBar.setScrubberColor(Color.WHITE);
            timeBar.setBufferedColor(0xB3FFFFFF);
            timeBar.setUnplayedColor(0x52FFFFFF);
        }

        GradientDrawable skipBackground = new GradientDrawable();
        skipBackground.setShape(GradientDrawable.RECTANGLE);
        skipBackground.setCornerRadius(48 * getResources().getDisplayMetrics().density);
        skipBackground.setColor(Color.WHITE);
        skipButton.setBackground(skipBackground);
        skipButton.setTextColor(Color.BLACK);
        skipButton.setAllCaps(false);
    }

    private void updateSkipButton() {
        if (skipButton == null || player == null) return;
        if (isInWindow(introStartMs, introEndMs)) {
            skipButton.setText("Skip intro");
            skipButton.setVisibility(View.VISIBLE);
        } else if (isInWindow(outroStartMs, outroEndMs)) {
            skipButton.setText("Skip outro");
            skipButton.setVisibility(View.VISIBLE);
        } else {
            skipButton.setVisibility(View.GONE);
        }
    }

    private boolean isInWindow(long start, long end) {
        return player != null && start >= 0L && end > start && player.getCurrentPosition() >= start && player.getCurrentPosition() < end;
    }

    protected boolean isTvPlayer() { return false; }
    protected boolean shouldAutoPlay() { return true; }
    protected void configurePlayer() { }
    protected JSObject payload() {
        JSObject event = new JSObject();
        long position = player == null ? 0L : Math.max(0L, player.getCurrentPosition());
        long rawDuration = player == null ? C.TIME_UNSET : player.getDuration();
        long duration = rawDuration == C.TIME_UNSET ? 0L : Math.max(0L, rawDuration);
        event.put("positionMs", position);
        event.put("durationMs", duration);
        event.put("completed", completed);
        event.put("sessionId", getIntent().getStringExtra("sessionId"));
        event.put("mediaId", getIntent().getStringExtra("mediaId"));
        event.put("episodeId", getIntent().getStringExtra("episodeId"));
        return event;
    }

    private void emitProgress() {
        NativePlayerPlugin.emit("playerProgress", payload());
    }

    private void chooseEmbeddedBitmap() {
        String source = getIntent().getStringExtra(EXTRA_URL);
        if (source == null || player == null) return;
        String input = source.startsWith("content://")
                ? com.arthenica.ffmpegkit.FFmpegKitConfig.getSafParameterForRead(this, Uri.parse(source))
                : source;
        com.arthenica.ffmpegkit.FFprobeKit.getMediaInformationAsync(input, session -> {
            com.arthenica.ffmpegkit.MediaInformation media = session.getMediaInformation();
            ArrayList<com.arthenica.ffmpegkit.StreamInformation> tracks = new ArrayList<>();
            if (media != null) for (com.arthenica.ffmpegkit.StreamInformation track : media.getStreams()) {
                String codec = track.getCodec();
                if ("hdmv_pgs_subtitle".equals(codec) || "dvd_subtitle".equals(codec)) tracks.add(track);
            }
            runOnUiThread(() -> {
                if (isDestroyed() || isFinishing()) return;
                if (tracks.isEmpty()) {
                    android.widget.Toast.makeText(this, "No embedded bitmap tracks found.", android.widget.Toast.LENGTH_SHORT).show();
                    return;
                }
                String[] names = new String[tracks.size()];
                for (int i = 0; i < names.length; i++) {
                    com.arthenica.ffmpegkit.StreamInformation track = tracks.get(i);
                    names[i] = ("hdmv_pgs_subtitle".equals(track.getCodec()) ? "PGS" : "VobSub") + " · Track " + track.getIndex();
                }
                new androidx.appcompat.app.AlertDialog.Builder(this).setTitle("Embedded bitmap tracks")
                    .setItems(names, (dialog, selected) -> extractEmbeddedBitmap(input, tracks.get(selected).getIndex())).show();
            });
        });
    }

    private void extractEmbeddedBitmap(String source, Long track) {
        if (track == null || track < 0) return;
        java.io.File output = new java.io.File(getCacheDir(), "bitmap-" + java.util.UUID.randomUUID() + ".mks");
        com.arthenica.ffmpegkit.FFmpegKit.executeWithArgumentsAsync(new String[]{"-y", "-i", source, "-map", "0:" + track,
            "-c:s", "copy", "-fs", "67108864", "-f", "matroska", output.getPath()}, result -> runOnUiThread(() -> {
            if (isDestroyed() || isFinishing() || !com.arthenica.ffmpegkit.ReturnCode.isSuccess(result.getReturnCode()) || output.length() < 512) {
                output.delete();
                return;
            }
            if (extractedBitmap != null) extractedBitmap.delete();
            extractedBitmap = output;
            player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build());
            assSubtitleView.loadFiles(java.util.Collections.singletonList(Uri.fromFile(output)), 0);
        }));
    }

    private static final int PICK_SUBTITLES = 1417;

    private void pickSubtitleFiles() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(intent, PICK_SUBTITLES); }
        catch (android.content.ActivityNotFoundException ignored) { }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_SUBTITLES || result != RESULT_OK || data == null || player == null || assSubtitleView == null) return;
        ArrayList<Uri> selected = new ArrayList<>();
        android.content.ClipData clip = data.getClipData();
        if (clip != null) for (int index = 0; index < Math.min(2, clip.getItemCount()); index++) selected.add(clip.getItemAt(index).getUri());
        else if (data.getData() != null) selected.add(data.getData());
        if (selected.isEmpty()) return;
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build());
        androidx.media3.common.Format video = player.getVideoFormat();
        assSubtitleView.loadFiles(selected, video == null || !Float.isFinite(video.frameRate) ? 0 : video.frameRate);
    }

    private void checkRestorationBudget() {
        if (!videoRestore || player == null || !player.isPlaying()) return;
        androidx.media3.exoplayer.DecoderCounters counters = player.getVideoDecoderCounters();
        if (counters == null) return;
        counters.ensureUpdated();
        int rendered = counters.renderedOutputBufferCount - renderedFrames;
        int dropped = counters.droppedBufferCount - droppedFrames;
        renderedFrames = counters.renderedOutputBufferCount;
        droppedFrames = counters.droppedBufferCount;
        if (rendered + dropped > 24 && dropped > (rendered + dropped) / 4) disableRestoration();
    }

    private void disableRestoration() {
        videoRestore = false;
        player.setVideoEffects(java.util.Collections.emptyList());
    }

    private boolean canEnterPiP() {
        return !isTvPlayer() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && player != null && compactView == null
                && getPackageManager().hasSystemFeature("android.software.picture_in_picture");
    }

    private PictureInPictureParams playerPiPParams() {
        VideoSize size = player.getVideoSize();
        double actual = (double)Math.max(1, size.width) / Math.max(1, size.height);
        Rational aspect = new Rational((int)Math.round(Math.max(0.43, Math.min(2.32, actual)) * 1000), 1000);
        Rect bounds = new Rect();
        playerView.getGlobalVisibleRect(bounds);
        PictureInPictureParams.Builder params = new PictureInPictureParams.Builder().setAspectRatio(aspect);
        if (!bounds.isEmpty()) params.setSourceRectHint(bounds);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setAutoEnterEnabled(player.isPlaying() && getIntent().getBooleanExtra("autoPiP", false));
        }
        return params.build();
    }

    private void updatePiPParams() {
        if (canEnterPiP()) setPictureInPictureParams(playerPiPParams());
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && compactView != null) {
            setPictureInPictureParams(new PictureInPictureParams.Builder().setAutoEnterEnabled(false).build());
        }
    }

    private void enterPlayerPiP() {
        if (canEnterPiP() && !isInPictureInPictureMode()) enterPictureInPictureMode(playerPiPParams());
    }

    @Override public void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && player != null && player.isPlaying()
                && getIntent().getBooleanExtra("autoPiP", false)) enterPlayerPiP();
    }

    @Override public void onPictureInPictureModeChanged(boolean inPiP, Configuration config) {
        super.onPictureInPictureModeChanged(inPiP, config);
        if (floatingActions != null) floatingActions.setVisibility(inPiP ? View.GONE : View.VISIBLE);
        if (playerView != null) {
            playerView.setUseController(!inPiP);
            if (inPiP) playerView.hideController();
        }
        if (inPiP && skipButton != null) skipButton.setVisibility(View.GONE);
    }

    private void showCompactPlayer() {
        androidx.fragment.app.FragmentActivity host = NativePlayerPlugin.hostActivity();
        if (host == null || host == this || host.isFinishing() || player == null || compactView != null) return;
        ViewGroup root = host.findViewById(android.R.id.content);
        if (!(root instanceof FrameLayout)) return;
        float density = getResources().getDisplayMetrics().density;
        compactContainer = new FrameLayout(host);
        compactContainer.setBackgroundColor(0xff000000);
        compactContainer.setElevation(24 * density);
        compactView = new PlayerView(host);
        compactView.setUseController(true);
        compactView.setShowSubtitleButton(true);
        compactContainer.addView(compactView, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout controls = new LinearLayout(host);
        Button expand = new Button(host);
        expand.setText("Expand");
        expand.setOnClickListener(view -> restoreCompactPlayer(true));
        controls.addView(expand);
        Button close = new Button(host);
        close.setText("Close");
        close.setOnClickListener(view -> { restoreCompactPlayer(false); finish(); });
        controls.addView(close);
        compactContainer.addView(controls, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END));
        FrameLayout.LayoutParams placement = new FrameLayout.LayoutParams((int)(280 * density), (int)(180 * density), Gravity.BOTTOM | Gravity.END);
        placement.setMargins(0, 0, (int)(12 * density), (int)(86 * density));
        root.addView(compactContainer, placement);
        PlayerView.switchTargetView(player, playerView, compactView);
        moveAssOverlay(compactView);
        updatePiPParams();
        NativePlayerPlugin.emit("playerMinimized", payload());
        startActivity(new Intent(this, host.getClass()).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
    }

    private void moveAssOverlay(PlayerView target) {
        if (assSubtitleView == null || target.getOverlayFrameLayout() == null) return;
        if (assSubtitleView.getParent() instanceof ViewGroup) ((ViewGroup)assSubtitleView.getParent()).removeView(assSubtitleView);
        target.getOverlayFrameLayout().addView(assSubtitleView, new FrameLayout.LayoutParams(-1, -1));
        assSubtitleView.attach(player, target);
    }

    private void restoreCompactPlayer(boolean expand) {
        if (compactView == null) return;
        PlayerView.switchTargetView(player, compactView, playerView);
        moveAssOverlay(playerView);
        if (compactContainer.getParent() instanceof ViewGroup) ((ViewGroup)compactContainer.getParent()).removeView(compactContainer);
        compactContainer = null;
        compactView = null;
        if (expand) {
            NativePlayerPlugin.emit("playerExpanded", payload());
            startActivity(new Intent(this, getClass()).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
        }
        updatePiPParams();
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Persist the exact position when the player loses focus (home button,
        // PiP, incoming call) so reopening resumes here even if the process
        // dies before onDestroy runs.
        emitProgress();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(ticker);
        restoreCompactPlayer(false);
        if (mediaSession != null) { mediaSession.release(); mediaSession = null; }
        emitProgress();
        if (!closingEventSent) {
            closingEventSent = true;
            NativePlayerPlugin.emit("playerClosed", payload());
        }
        if (assSubtitleView != null) { assSubtitleView.destroy(); assSubtitleView = null; }
        if (extractedBitmap != null) extractedBitmap.delete();
        if (player != null) {
            player.release();
            player = null;
        }
        WeakReference<PlayerActivity> ref = activeActivityRef;
        if (ref != null && ref.get() == this) activeActivityRef = null;
        super.onDestroy();
    }
}
