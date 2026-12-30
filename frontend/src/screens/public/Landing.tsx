import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { colors, fonts, radius, shadow } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import { pageScale } from '../../web/viewport';
import { useLive } from '../../context/LiveContext';
import { Button, Logo, TextLink } from '../../ui';
import { MarketingFooter, MarketingHeader } from '../../layout/AuthLayout';
import { FeatherIcon } from '../../pen/FeatherIcon';

const NATIVE_DRIVER = false;
/** On the web, section titles are <h2> and card titles <h3> (the page title is the <h1>). */
const H2: any = Platform.OS === 'web' ? { 'aria-level': 2 } : {};
const H3: any = Platform.OS === 'web' ? { 'aria-level': 3 } : {};
/** Decorative parts that screen readers skip. */
const DECORATIVE: any = { 'aria-hidden': true, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' };

const FEATURES = [
  { icon: 'heart-outline', title: 'Self-Reflection First', text: 'Understand your readiness, values and preferences.' },
  { icon: 'chatbubble-ellipses-outline', title: 'Meaningful Conversations', text: 'Guided prompts for deeper, more authentic conversations.' },
  { icon: 'people-outline', title: 'Involve Family (Optional)', text: "Bring your family in when you're ready." },
  { icon: 'flash-outline', title: 'Setu Guide', text: 'Suggestions for conversations and next steps, throughout your journey.' },
] as const;

const PATH = [
  { icon: 'document-text-outline', title: 'Self-Reflection', text: 'Explore your values, lifestyle, and relationship expectations.' },
  { icon: 'person-add-outline', title: 'Discover', text: 'Find compatible profiles aligned with your preferences.' },
  { icon: 'chatbubbles-outline', title: 'Connect', text: 'Start guided conversations with thoughtful prompts.' },
  { icon: 'heart-outline', title: 'Understand', text: 'Build mutual understanding over time, at a pace you both choose.' },
  { icon: 'people-outline', title: 'Next Steps', text: 'Involve family (optional) and take the relationship forward at your pace.' },
] as const;

/** Signed-out home. Desktop: the "Introduction screen" design. Phone: the App "Welcome Screen". */
export default function Landing({ navigation, route }: any) {
  const { wide } = useLayout();
  // The whole params object, not only the section: each header click navigates with new params, so
  // the same section (or the top, from the logo) can be asked for again after scrolling away.
  return wide ? <WebLanding navigation={navigation} request={route?.params} /> : <Welcome navigation={navigation} />;
}

/**
 * Phone welcome. The first page invites the visitor in; "Get started" opens the explore pages (the
 * journey, what suggestions are based on, the two keys), which can then be swiped and each end in
 * sign-up. Before "Get started" there is nothing to swipe to (owner request, 25 Dec 2026).
 */
function Welcome({ navigation }: any) {
  const { width } = useLayout();
  const penOn = useLive().on('pen');
  const collageWidth = Math.min(350, width - 40);
  const collageHeight = Math.min(320, Math.max(220, collageWidth * 0.91));
  const titleFontSize = Math.min(36, Math.max(28, width * 0.0624));
  const [page, setPage] = useState(0);

  const { height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fullH = Math.max(winH - insets.top - insets.bottom, 520);
  // Width and height only. No flexBasis here: React Native Web wraps each page of a paging
  // ScrollView in a column flex View, where flex-basis means height, so pages came out too short.
  const pageStyle = { width, height: fullH };

  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const pager = useRef<ScrollViewInstance | null>(null);
  const scrollX = useState(() => new Animated.Value(0))[0];
  const promptProgress = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!showPromptPreview) return;
    promptProgress.setValue(0);
    const animation = Animated.spring(promptProgress, { toValue: 1, useNativeDriver: NATIVE_DRIVER, speed: 18, bounciness: 4 });
    animation.start();
    return () => animation.stop();
  }, [showPromptPreview, promptProgress]);
  const pageMotion = (index: number) => ({
    opacity: scrollX.interpolate({
      inputRange: [(index - 1) * width, index * width, (index + 1) * width],
      outputRange: [0.76, 1, 0.76],
      extrapolate: 'clamp',
    }),
    transform: [
      {
        translateX: scrollX.interpolate({
          inputRange: [(index - 1) * width, index * width, (index + 1) * width],
          outputRange: [width * 0.06, 0, -width * 0.06],
          extrapolate: 'clamp',
        }),
      },
      {
        scale: scrollX.interpolate({
          inputRange: [(index - 1) * width, index * width, (index + 1) * width],
          outputRange: [0.97, 1, 0.97],
          extrapolate: 'clamp',
        }),
      },
    ],
  });
  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    pager.current?.scrollTo({ x: width * nextPage, animated: true });
  };
  const signup = () => navigation.navigate('SignUp');
  // The explore pages are added on "Get started"; once they are laid out, the pager moves to the first.
  const [started, setStarted] = useState(false);
  const startPending = useRef(false);
  const start = () => {
    if (started) return goToPage(1);
    startPending.current = true;
    setStarted(true);
    // Some browsers report the new content size late, or not at all: move anyway once the pages
    // have had time to lay out (a second scroll to the same place does nothing).
    setTimeout(() => { if (startPending.current) goToPage(1); }, 160);
    setTimeout(() => { if (startPending.current) { startPending.current = false; goToPage(1); } }, 650);
  };
  // The first impression: the photos settle in one after another and the notes float gently.
  // Nothing moves when the phone asks for reduced motion.
  const reduceMotion = useReduceMotion();
  const intro = useState(() => new Animated.Value(0))[0];
  const float = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (reduceMotion) { intro.setValue(1); return; }
    const a = Animated.timing(intro, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE_DRIVER });
    a.start();
    return () => a.stop();
  }, [reduceMotion, intro]);
  useEffect(() => {
    if (reduceMotion || page !== 0) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE_DRIVER }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, page, float]);
  const tileIn = (i: number, deg: number) => {
    const from = i * 0.14;
    const p = intro.interpolate({ inputRange: [from, Math.min(1, from + 0.5)], outputRange: [0, 1], extrapolate: 'clamp' });
    return {
      opacity: p,
      transform: [
        { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
        { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
        { rotate: `${deg}deg` },
      ],
    };
  };
  const badgeFloat = (i: number, deg: number) => ({
    opacity: intro.interpolate({ inputRange: [0.55, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      { translateY: float.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0, -3.5] : [-3.5, 0] }) },
      { rotate: `${deg}deg` },
    ],
  });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: page === 2 ? '#07211C' : '#F8F5E9' }} edges={['top', 'left', 'right', 'bottom']}>
      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, height: fullH }}
        contentContainerStyle={{ height: fullH }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: NATIVE_DRIVER })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
        onContentSizeChange={(contentWidth) => {
          if (startPending.current && contentWidth > width * 1.5) {
            startPending.current = false;
            goToPage(1);
          }
        }}
      >
        <Animated.View style={[pageStyle, pageMotion(0)]}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.mobileScroll}>
            <View style={styles.mobileContent}>
              <WelcomeBrand />
              <Text style={[styles.mobileTitle, { fontSize: titleFontSize, lineHeight: Math.round(titleFontSize * 1.22) }]} accessibilityRole="header">Meet with Trust,{'\n'}Move at Your Pace</Text>
              <View style={[styles.mobileCollage, { height: collageHeight }]} accessible={false}>
                <Animated.View style={[styles.mobilePhoto, styles.mobilePhotoMain, tileIn(0, -8)]}>
                  <Image source={require('../../../assets/photos/welcome-sunset.jpg')} style={styles.mobilePhotoImage} resizeMode="cover" />
                </Animated.View>
                <Animated.View style={[styles.mobilePhoto, styles.mobilePhotoTop, tileIn(1, 7)]}>
                  <Image source={require('../../../assets/photos/welcome-hands.jpg')} style={styles.mobilePhotoImage} resizeMode="cover" />
                </Animated.View>
                <Animated.View style={[styles.mobilePhoto, styles.mobilePhotoLeft, tileIn(2, -7)]}>
                  <Image source={require('../../../assets/photos/welcome-chai.jpg')} style={styles.mobilePhotoOval} resizeMode="cover" />
                </Animated.View>
                <Animated.View style={[styles.mobilePhoto, styles.mobilePhotoRight, tileIn(3, 6)]}>
                  <Image source={require('../../../assets/photos/welcome-attire.jpg')} style={styles.mobilePhotoImage} resizeMode="cover" />
                </Animated.View>
                <Animated.View style={[styles.mobileBadge, styles.mobileBadgeFace, badgeFloat(0, -6)]}>
                  <Text style={styles.mobileBadgeText}>Adults 18+</Text>
                </Animated.View>
                <Animated.View style={[styles.mobileBadge, styles.mobileBadgeAnonymous, badgeFloat(1, 5)]}>
                  <Text style={styles.mobileBadgeText}>You choose what shows</Text>
                  <Ionicons name="eye-off-outline" size={10} color="#315546" />
                </Animated.View>
                <Animated.View style={[styles.mobileBadge, styles.mobileBadgePressure, badgeFloat(2, -5)]}>
                  <Text style={styles.mobileBadgeText}>Zero Pressure</Text>
                </Animated.View>
                <Animated.View style={[styles.mobileBadge, styles.mobileBadgePrivacy, badgeFloat(3, 5)]}>
                  <Text style={styles.mobileBadgeText}>Private reflections</Text>
                </Animated.View>
              </View>
              <GetStartedSlide onStart={start} reduceMotion={reduceMotion} />
              <View style={styles.mobileAuthLinks}>
                <Text style={styles.mobileLogin}>Already have an account?</Text>
                <TextLink title="Log in" color="#4B7857" size={14} onPress={() => navigation.navigate('Login')} />
              </View>
              <View style={styles.mobileLegal} role="navigation" accessibilityLabel="Help and policies">
                {[['Privacy', 'privacy-policy'], ['Terms', 'terms'], ['Guidelines', 'community-guidelines'], ['Safety', 'safety']].map(([label, slug]) => (
                  <TextLink key={slug} title={label} color="#3E6B4D" size={12.5} onPress={() => navigation.navigate('Info', { slug })} />
                ))}
                {penOn ? (
                  <Pressable onPress={() => navigation.navigate('PenHome')} accessibilityRole="link" accessibilityLabel="Pen" hitSlop={8}>
                    <FeatherIcon size={17} color="#3E6B4D" />
                  </Pressable>
                ) : null}
                <TextLink title="Careers" color="#3E6B4D" size={12.5} onPress={() => navigation.navigate('CareersHome')} />
              </View>
            </View>
          </ScrollView>
        </Animated.View>

        {/* One condition per page: the pager wraps each child as a page, and a fragment would be one. */}
        {started ? (
        <Animated.View style={[pageStyle, pageMotion(1)]}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.mobileScroll}>
            <View style={styles.mobileContent}>
              <WelcomeBrand />
              <View style={styles.journeyHeading}>
                <Text style={styles.journeyTitle} accessibilityRole="header">The Journey · Steps 1–5</Text>
                <Text style={styles.journeySubtitle}>How our intentional path works</Text>
              </View>
              <View style={styles.journeyCards}>
                <View style={[styles.journeyCard, styles.journeyCardMint]}>
                  <View style={styles.journeyCardHeader}>
                    <Text style={styles.journeyCardTitle}>01 | Share{'\n'}Your Intent</Text>
                    <View style={styles.journeyIconMint}><Ionicons name="compass-outline" size={27} color="#477D68" /></View>
                  </View>
                  <Text style={styles.journeyCardText}>Say what you are looking for. Document verification is optional.</Text>
                </View>
                <View style={[styles.journeyCard, styles.journeyCardCream]}>
                  <View style={styles.journeyCardHeader}>
                    <Text style={styles.journeyCardTitle}>02 | Share at Your Pace</Text>
                    <View style={styles.journeyIconColumn}>
                      <Ionicons name="person-circle-outline" size={30} color="#7F8C86" />
                      <Text style={styles.concealedBadge}>Your choice</Text>
                    </View>
                  </View>
                  <Text style={styles.journeyCardText}>Choose what others see. You can show only your initial and keep photos for connections.</Text>
                </View>
                <View style={[styles.journeyCard, styles.journeyCardPink]}>
                  <View style={styles.journeyCardHeader}>
                    <Text style={styles.journeyCardTitle}>03 | Both{'\n'}Say Yes</Text>
                    <View style={styles.journeyIconPink}><Ionicons name="key-outline" size={27} color={colors.primaryText} /></View>
                  </View>
                  <Text style={styles.journeyCardText}>A chat opens only when you have both accepted the connection.</Text>
                </View>
              </View>
              <View style={styles.journeyCards}>
                <View style={[styles.journeyCard, styles.journeyCardMint, styles.journeyCardTall]}>
                  <View style={styles.journeyCardHeader}>
                    <Text style={styles.journeyCardTitle}>04 | Reflect, with{'\n'}Setu Guide Ideas</Text>
                    <View style={styles.journeyIconMint}><Ionicons name="leaf-outline" size={25} color="#477D68" /></View>
                  </View>
                  <Text style={styles.journeyCardText}>Reflect privately on your shared life vision. Setu Guide, an automated guide, can suggest questions.</Text>
                  <Pressable
                    onPress={() => setShowPromptPreview((shown) => !shown)}
                    accessibilityRole="button"
                    aria-expanded={showPromptPreview}
                    style={styles.previewButton}
                  >
                    <Text style={styles.previewButtonText}>{showPromptPreview ? 'Hide Prompt' : 'Preview Prompts'}</Text>
                  </Pressable>
                  {showPromptPreview && (
                    <Animated.Text style={[styles.promptPreview, {
                      opacity: promptProgress,
                      transform: [{ translateY: promptProgress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
                    }]}>
                      “What does a meaningful shared life look like to you?”
                    </Animated.Text>
                  )}
                </View>
                <View style={[styles.journeyCard, styles.journeyCardPink, styles.journeyCardFamily]}>
                  <View style={styles.journeyCardHeader}>
                    <Text style={styles.journeyCardTitle}>05 | Optional{'\n'}Family Choice</Text>
                    <View style={styles.journeyIconPink}><Ionicons name="people-outline" size={27} color={colors.primaryText} /></View>
                  </View>
                  <Text style={styles.journeyCardText}>Bring family in on your own terms. You choose what they can see.</Text>
                </View>
              </View>
              <View style={styles.journeyActions}>
                <Pressable onPress={signup} accessibilityRole="button" accessibilityLabel="Skip to create account" style={({ pressed }) => [styles.skipButton, pressed && styles.communityButtonPressed]}>
                  <Text style={styles.skipButtonText}>Skip</Text>
                </Pressable>
                <Pressable onPress={() => goToPage(2)} accessibilityRole="button" accessibilityLabel="Continue to what suggestions are based on" style={({ pressed }) => [styles.communityButton, pressed && styles.communityButtonPressed]}>
                  <Text style={styles.communityButtonText}>What You Share</Text>
                  <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </Animated.View>
        ) : null}

        {started ? (
        <Animated.View style={[pageStyle, pageMotion(2)]}>
          <RotaryNatureScreen width={width} height={fullH} onContinue={() => goToPage(3)} onSkip={signup} />
        </Animated.View>
        ) : null}

        {started ? (
        <Animated.View style={[pageStyle, pageMotion(3)]}>
          <TwoKeyVaultScreen width={width} height={fullH} onContinue={signup} onSkip={signup} />
        </Animated.View>
        ) : null}
      </Animated.ScrollView>
    </SafeAreaView>
  );
}
function WelcomeBrand() {
  return (
    <View style={styles.mobileHeader}>
      <View style={{ width: 44 }} />
      <View style={{ alignItems: 'center' }}>
        <Image source={require('../../../assets/brand-logo.png')} style={{ width: 34, height: 34, resizeMode: 'contain' }} accessibilityLabel="Sambandh logo" />
        <Text style={styles.mobileBrand}>Sambandh</Text>
      </View>
      <View style={{ width: 44 }} />
    </View>
  );
}

/** True while the phone or browser asks for reduced motion. */
function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (live) setReduce(Boolean(r)); }).catch(() => {});
    const sub: any = (AccessibilityInfo as any).addEventListener?.('reduceMotionChanged', (r: boolean) => setReduce(Boolean(r)));
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return reduce;
}

/**
 * "Get started" as a slide: tap it anywhere, press Enter, or slide the handle to the right. Each opens
 * the explore pages. A light passes over it now and then so it reads as something to slide.
 */
function GetStartedSlide({ onStart, reduceMotion }: { onStart: () => void; reduceMotion: boolean }) {
  const KNOB = 40;
  const PAD = 4;
  const [trackW, setTrackW] = useState(0);
  const x = useState(() => new Animated.Value(0))[0];
  const shine = useState(() => new Animated.Value(0))[0];
  const max = Math.max(0, trackW - KNOB - PAD * 2);
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(1400),
      Animated.timing(shine, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: NATIVE_DRIVER }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, shine]);
  // The gesture is made again only when the track is measured or the action changes (never mid-slide).
  const pan = useMemo(() => {
    const finish = () => {
      Animated.timing(x, { toValue: max, duration: 150, useNativeDriver: NATIVE_DRIVER }).start(() => {
        onStart();
        setTimeout(() => x.setValue(0), 500);
      });
    };
    // Distances are in the app's pixels: on a phone showing the desktop site, the page's pixels are
    // pageScale() times smaller.
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(max, g.dx / pageScale()))),
      onPanResponderRelease: (_, g) => {
        const d = g.dx / pageScale();
        if (Math.abs(d) < 6 || d > max * 0.5) finish();
        else Animated.spring(x, { toValue: 0, useNativeDriver: NATIVE_DRIVER, speed: 20, bounciness: 6 }).start();
      },
      onPanResponderTerminate: () => { Animated.spring(x, { toValue: 0, useNativeDriver: NATIVE_DRIVER }).start(); },
    });
  }, [max, onStart, x]);
  return (
    <Pressable
      onPress={onStart}
      accessibilityRole="button"
      accessibilityLabel="Get started"
      accessibilityHint="Opens a short tour of how Sambandh works. You can also slide the handle to the right."
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
      style={({ pressed }) => [styles.getStarted, pressed && styles.communityButtonPressed]}
    >
      <Animated.View pointerEvents="none" style={[styles.slideFill, { width: Animated.add(x, KNOB + PAD * 2) }]} />
      {trackW ? (
        <Animated.View pointerEvents="none" style={[styles.slideShine, {
          transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-90, trackW + 30] }) }, { skewX: '-20deg' }],
        }]} />
      ) : null}
      <Text style={styles.getStartedText} pointerEvents="none">Get started</Text>
      <View style={styles.slideChevrons} pointerEvents="none" {...DECORATIVE}>
        <Ionicons name="chevron-forward" size={14} color="rgba(255,255,255,0.35)" />
        <Ionicons name="chevron-forward" size={14} color="rgba(255,255,255,0.6)" style={{ marginLeft: -7 }} />
        <Ionicons name="chevron-forward" size={14} color="#FFFFFF" style={{ marginLeft: -7 }} />
      </View>
      <Animated.View {...pan.panHandlers} {...DECORATIVE} style={[styles.slideKnob, { transform: [{ translateX: x }] }]}>
        <Ionicons name="arrow-forward" size={18} color="#0E5944" />
      </Animated.View>
    </Pressable>
  );
}

/**
 * What a suggestion is based on, as a dial. The six facets are the reasons Discover can give (only
 * things both people show on their profiles); each example is worded as the app words it. Tap a
 * facet, the centre or "Turn the dial" to move on. There is no score anywhere on it.
 */
const FACETS = [
  { key: 'intent', label: 'Looking for', example: 'You are both looking for marriage' },
  { key: 'values', label: 'Values', example: 'You both value honesty and family' },
  { key: 'interests', label: 'Interests', example: 'You both enjoy music and travel' },
  { key: 'languages', label: 'Languages', example: 'You both speak Bengali and Hindi' },
  { key: 'city', label: 'City', example: 'You are both in Kolkata' },
  { key: 'lifestyle', label: 'Lifestyle', example: 'You share a food preference: vegetarian' },
] as const;

function RotaryNatureScreen({ width, height, onContinue, onSkip }: { width: number; height: number; onContinue: () => void; onSkip: () => void }) {
  const reduceMotion = useReduceMotion();
  const [active, setActive] = useState(0);
  const turn = useState(() => new Animated.Value(0))[0];
  const drift = useState(() => new Animated.Value(0))[0];
  const fade = useState(() => new Animated.Value(1))[0];
  const steps = useRef(0);
  const S = Math.round(Math.max(236, Math.min(350, width - 32, height - 330)));
  const C = S / 2;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(Animated.timing(drift, { toValue: 1, duration: 60000, easing: Easing.linear, useNativeDriver: NATIVE_DRIVER }));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, drift]);
  const go = (next: number) => {
    const target = ((next % FACETS.length) + FACETS.length) % FACETS.length;
    // Turn the short way round, and keep counting so the pointer never spins back through zero.
    let delta = target - (((steps.current % 6) + 6) % 6);
    if (delta > 3) delta -= 6;
    if (delta < -3) delta += 6;
    steps.current += delta;
    if (reduceMotion) { turn.setValue(steps.current * 60); setActive(target); return; }
    Animated.spring(turn, { toValue: steps.current * 60, useNativeDriver: NATIVE_DRIVER, speed: 9, bounciness: 7 }).start();
    Animated.timing(fade, { toValue: 0, duration: 110, useNativeDriver: NATIVE_DRIVER }).start(() => {
      setActive(target);
      Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: NATIVE_DRIVER }).start();
    });
  };
  const pointer = turn.interpolate({ inputRange: [-3600, 3600], outputRange: ['-3600deg', '3600deg'] });
  const ringSpin = drift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const ringBack = drift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });
  const ticks = Array.from({ length: 120 }, (_, i) => {
    const major = i % 10 === 0;
    return <Line key={i} x1="200" y1={major ? '44' : '47'} x2="200" y2="54" stroke={major ? '#E7C98A' : '#8FA898'} strokeWidth={major ? 1.6 : 0.7} opacity={major ? 0.95 : 0.55} transform={`rotate(${i * 3} 200 200)`} />;
  });
  const labelR = S * 0.443;
  const facet = FACETS[active];
  return (
    <View style={styles.dialScreen}>
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <RadialGradient id="dialGlowTop" cx="50%" cy="38%" r="55%">
            <Stop offset="0%" stopColor="#E7C98A" stopOpacity="0.20" />
            <Stop offset="100%" stopColor="#07211C" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="dialGlowRose" cx="50%" cy="95%" r="60%">
            <Stop offset="0%" stopColor="#D9728F" stopOpacity="0.22" />
            <Stop offset="100%" stopColor="#07211C" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="195" cy="380" r="380" fill="url(#dialGlowTop)" />
        <Circle cx="195" cy="844" r="420" fill="url(#dialGlowRose)" />
        {[0.08, 0.16, 0.24, 0.32, 0.42, 0.55, 0.68, 0.8].map((p, i) => (
          <Circle key={i} cx={30 + ((i * 97) % 330)} cy={240 + ((i * 151) % 520)} r={1 + (i % 3) * 0.6} fill="#F3DDA6" opacity={0.25 + p * 0.3} />
        ))}
      </Svg>
      <View style={styles.dialBody}>
      <View style={styles.dialHeading}>
        <Text style={styles.dialEyebrow}>WHAT SUGGESTIONS SHOW</Text>
        <Text style={styles.dialTitle} accessibilityRole="header">See What You Share</Text>
      </View>
      <View style={styles.dialCanvas}>
        <View style={{ width: S, height: S }}>
          {/* Glow and the slowly turning rings (decorative). */}
          <Animated.View pointerEvents="none" {...DECORATIVE} style={[StyleSheet.absoluteFill, { transform: [{ rotate: ringSpin }] }]}>
            <Svg width={S} height={S} viewBox="0 0 400 400">
              <Defs>
                <RadialGradient id="dialHalo" cx="50%" cy="50%" r="50%">
                  <Stop offset="55%" stopColor="#E7C98A" stopOpacity="0" />
                  <Stop offset="78%" stopColor="#E7C98A" stopOpacity="0.16" />
                  <Stop offset="100%" stopColor="#E7C98A" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx="200" cy="200" r="199" fill="url(#dialHalo)" />
              <Circle cx="200" cy="200" r="194" fill="none" stroke="#E7C98A" strokeWidth="1.6" opacity="0.9" />
              <Circle cx="200" cy="200" r="186" fill="none" stroke="#D9728F" strokeWidth="1.2" opacity="0.7" strokeDasharray="2 6" />
              <Path d="M200 6 A194 194 0 0 1 394 200" fill="none" stroke="#F6E2B0" strokeWidth="3" opacity="0.55" strokeLinecap="round" />
              <Path d="M200 394 A194 194 0 0 1 6 200" fill="none" stroke="#E79AB0" strokeWidth="2.4" opacity="0.45" strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Animated.View pointerEvents="none" {...DECORATIVE} style={[StyleSheet.absoluteFill, { transform: [{ rotate: ringBack }] }]}>
            <Svg width={S} height={S} viewBox="0 0 400 400">
              <Circle cx="200" cy="200" r="132" fill="none" stroke="#E7C98A" strokeWidth="0.8" opacity="0.45" strokeDasharray="1 5" />
            </Svg>
          </Animated.View>
          {/* The dial face and its ticks turn with the pointer. */}
          <Animated.View pointerEvents="none" {...DECORATIVE} style={[StyleSheet.absoluteFill, { transform: [{ rotate: pointer }] }]}>
            <Svg width={S} height={S} viewBox="0 0 400 400">
              <Circle cx="200" cy="200" r="160" fill="#0C3029" stroke="#3F6B5C" strokeWidth="1" />
              <G>{ticks}</G>
              <Path d="M200 74 L209 58 L200 62 L191 58 Z" fill="#F3D89C" />
              <Path d="M170 59 A142 142 0 0 1 230 59" fill="none" stroke="#F3D89C" strokeWidth="3.5" strokeLinecap="round" />
            </Svg>
          </Animated.View>
          {/* Facets around the face. */}
          {FACETS.map((f, i) => {
            const a = (-90 + i * 60) * (Math.PI / 180);
            const on = i === active;
            return (
              <Pressable
                key={f.key}
                onPress={() => go(i)}
                accessibilityRole="button"
                accessibilityLabel={`${f.label}. Example: ${f.example}`}
                aria-selected={on}
                hitSlop={6}
                style={[styles.dialFacet, { left: C + Math.cos(a) * labelR - 46, top: C + Math.sin(a) * labelR - 13 }]}
              >
                <Text style={[styles.dialFacetText, on && styles.dialFacetTextOn]} numberOfLines={1}>{f.label.toUpperCase()}</Text>
                <View style={[styles.dialFacetDot, on && styles.dialFacetDotOn]} />
              </Pressable>
            );
          })}
          {/* The centre: the example reason for the facet the pointer is on. */}
          <Pressable
            onPress={() => go(active + 1)}
            accessibilityRole="button"
            accessibilityLabel={`${facet.label}. Example: ${facet.example}. Show the next one`}
            style={[styles.dialCenter, { width: S * 0.52, height: S * 0.52, borderRadius: S * 0.26, left: C - S * 0.26, top: C - S * 0.26 }]}
          >
            <Animated.View style={{ opacity: fade, alignItems: 'center', paddingHorizontal: 10 }} aria-live="polite">
              <Text style={styles.dialCenterEyebrow}>{facet.label.toUpperCase()}</Text>
              <Text style={[styles.dialCenterText, { fontSize: S < 300 ? 14 : 16, lineHeight: S < 300 ? 19 : 22 }]}>“{facet.example}”</Text>
              <Text style={styles.dialCenterNote}>Example</Text>
            </Animated.View>
          </Pressable>
        </View>
        <Pressable onPress={() => go(active + 1)} accessibilityRole="button" accessibilityLabel="Turn the dial" style={({ pressed }) => [styles.dialKnob, pressed && styles.dialContinuePressed]}>
          <View style={styles.dialKnobFace}><Ionicons name="sync-outline" size={18} color="#4A3A12" /></View>
          <Text style={styles.dialKnobText}>Turn the dial</Text>
        </Pressable>
      </View>
      <Text style={styles.dialScoreLabel}>Each suggestion shows what you have in common, in words like these. No scores, no predictions.</Text>
      </View>
      <View style={styles.dialActions}>
        <Pressable
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Skip to create account"
          style={({ pressed }) => [styles.dialSkipButton, pressed && styles.dialContinuePressed]}
        >
          <Text style={styles.dialSkipText}>Skip</Text>
        </Pressable>
        <Pressable
          onPress={onContinue}
          accessibilityRole="button"
          accessibilityLabel="Continue to how mutual consent works"
          style={({ pressed }) => [styles.dialContinueButton, pressed && styles.dialContinuePressed]}
        >
          <Text style={styles.dialContinueText}>Continue</Text>
          <Ionicons name="arrow-forward" size={17} color="#174D41" />
        </Pressable>
      </View>
    </View>
  );
}

function TwoKeyVaultScreen({ width, height, onContinue, onSkip }: { width: number; height: number; onContinue: () => void; onSkip: () => void }) {
  // The example starts with your key not turned: turning it (drag or tap) shows "You: Accepted".
  const [yourKeyTurned, setYourKeyTurned] = useState(false);
  const artSize = Math.min(width - 32, Math.max(190, height * 0.5));
  return (
    <View style={styles.vaultScreen}>
      <ScrollView style={styles.vaultScroll} contentContainerStyle={styles.vaultContent} showsVerticalScrollIndicator={false}>
        <View style={styles.vaultSafetyBadge}>
          <Ionicons name="key-outline" size={13} color="#A44D5D" />
          <Text style={styles.vaultSafetyText}>Mutual consent</Text>
        </View>
        <View style={styles.vaultInstructionGroup}>
          <Text style={styles.vaultInstruction}>Drag your key to turn it</Text>
        </View>
        <View style={[styles.vaultArtwork, { width: artSize, height: artSize }]}>
          <Svg width={artSize} height={artSize} viewBox="0 0 300 300">
            <Defs>
              <RadialGradient id="vaultGlow" cx="48%" cy="42%" r="62%">
                <Stop offset="0%" stopColor="#FAF7EC" stopOpacity="0.98" />
                <Stop offset="75%" stopColor="#E6ECE4" stopOpacity="0.9" />
                <Stop offset="100%" stopColor="#D6E3DA" stopOpacity="0.35" />
              </RadialGradient>
              <RadialGradient id="vaultHalo" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#F5E9BF" stopOpacity="0.55" />
                <Stop offset="70%" stopColor="#A8D9C6" stopOpacity="0.18" />
                <Stop offset="100%" stopColor="#F8F5E9" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="150" cy="150" r="143" fill="url(#vaultHalo)" />
            <Circle cx="150" cy="150" r="127" fill="url(#vaultGlow)" stroke="#B7C8BE" strokeWidth="2" />
            <Circle cx="150" cy="150" r="116" fill="none" stroke="#C9D7CC" strokeWidth="2" />
            <Path d="M49 150 A101 101 0 0 1 251 150" fill="none" stroke="#9CC8B5" strokeWidth="1.5" opacity="0.82" />
            <Path d="M49 150 A101 101 0 0 0 251 150" fill="none" stroke="#E6CB8A" strokeWidth="1.2" opacity="0.9" />
            <Circle cx="150" cy="150" r="88" fill="none" stroke="#9CC8B5" strokeWidth="1.5" opacity="0.8" />
          </Svg>
          <View style={[styles.vaultKeyPosition, { left: artSize * 0.18, top: artSize * 0.13, width: artSize * 0.5, height: artSize * 0.7 }]}>
            <VaultKey side="partner" />
          </View>
          <View style={[styles.vaultKeyPosition, { left: artSize * 0.32, top: artSize * 0.13, width: artSize * 0.5, height: artSize * 0.7 }]}>
            <VaultKey side="you" onTurn={() => setYourKeyTurned(true)} />
          </View>
        </View>
        <Text style={styles.vaultTitle} accessibilityRole="header">Two Keys,{'\n'}One Decision</Text>
        <Text style={styles.vaultSubtitle}>Nothing moves forward until you both agree</Text>
        <Text style={styles.vaultSubtext}>A chat opens only when you have both accepted, and each journey stage is complete only when you both complete it.</Text>
        <View style={styles.vaultStatusCard} accessible accessibilityLabel={`Example: Aanya and Rohan. You: ${yourKeyTurned ? 'accepted' : 'waiting'}. Rohan: not yet.`}>
          <View style={styles.vaultAvatars}>
            <View style={[styles.vaultAvatar, styles.vaultAvatarOne]}>
              <Ionicons name="person" size={24} color="#AAB6AD" />
            </View>
            <View style={[styles.vaultAvatar, styles.vaultAvatarTwo]}>
              <Ionicons name="person" size={24} color="#AAB6AD" />
            </View>
          </View>
          <View style={styles.vaultStatusDetails}>
            <Text style={styles.vaultNames}>Example: Aanya &amp; Rohan</Text>
            <View style={styles.vaultStatusRow}>
              <Ionicons name="key-outline" size={11} color="#517B62" />
              <Text style={styles.vaultStatusText}>You: {yourKeyTurned ? 'Accepted' : 'Waiting'}</Text>
              {yourKeyTurned && <Ionicons name="checkmark" size={12} color="#517B62" />}
            </View>
            <View style={styles.vaultStatusRow}>
              <Ionicons name="key-outline" size={11} color="#8A7148" />
              <Text style={styles.vaultStatusText}>Rohan: Not yet</Text>
            </View>
          </View>
        </View>
        <View style={styles.vaultActions}>
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel="Skip to create account"
            style={({ pressed }) => [styles.skipButton, styles.vaultSkipButton, pressed && styles.dialContinuePressed]}
          >
            <Text style={styles.skipButtonText}>Skip</Text>
          </Pressable>
          <Pressable
            onPress={onContinue}
            accessibilityRole="button"
            accessibilityLabel="Continue to account setup"
            accessibilityHint="Continue to the existing sign-up flow."
            style={({ pressed }) => [styles.vaultContinueButton, pressed && styles.dialContinuePressed]}
          >
            <Text style={styles.vaultContinueText}>Continue</Text>
            <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function VaultKey({ side, onTurn }: { side: 'you' | 'partner'; onTurn?: () => void }) {
  const initialAngle = side === 'you' ? -45 : 45;
  const rotation = useState(() => new Animated.Value(initialAngle))[0];
  const angle = rotation.interpolate({ inputRange: [-180, 180], outputRange: ['-180deg', '180deg'] });

  useEffect(() => {
    if (side !== 'partner') return;
    const motion = Animated.loop(Animated.sequence([
      Animated.timing(rotation, { toValue: initialAngle + 3, duration: 850, useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(rotation, { toValue: initialAngle - 3, duration: 850, useNativeDriver: NATIVE_DRIVER }),
    ]));
    motion.start();
    return () => motion.stop();
  }, [initialAngle, rotation, side]);

  // A drag of more than 28 px turns the key that way. A tap (released within 6 px of where it
  // started) turns it as a drag to the right does. A swipe of the welcome pages scrolls the pager,
  // which ends this gesture without a release, so the key stays as it was. Distances are in the
  // app's pixels: on a phone showing the desktop site the page's pixels are pageScale() times smaller.
  const moved = (gesture: { dx: number; dy: number }) => ({ dx: gesture.dx / pageScale(), dy: gesture.dy / pageScale() });
  const panResponder = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => side === 'you',
    onMoveShouldSetPanResponder: (_, gesture) => {
      const { dx, dy } = moved(gesture);
      return side === 'you' && (Math.abs(dx) > 4 || Math.abs(dy) > 4);
    },
    onPanResponderMove: (_, gesture) => {
      if (side === 'you') rotation.setValue(Math.max(-120, Math.min(30, initialAngle + moved(gesture).dx * 0.55)));
    },
    onPanResponderRelease: (_, gesture) => {
      if (side !== 'you') return;
      const { dx, dy } = moved(gesture);
      const tap = Math.hypot(dx, dy) < 6;
      const turned = tap || Math.abs(dx) > 28;
      const target = turned ? initialAngle + (tap || dx > 0 ? 52 : -52) : initialAngle;
      Animated.spring(rotation, { toValue: target, useNativeDriver: NATIVE_DRIVER, speed: 14, bounciness: 5 })
        .start(({ finished }) => { if (finished && turned) onTurn?.(); });
    },
    onPanResponderTerminate: () => {
      if (side === 'you') Animated.spring(rotation, { toValue: initialAngle, useNativeDriver: NATIVE_DRIVER }).start();
    },
  }))[0];

  const color = side === 'you' ? '#3C8B75' : colors.primary;
  const highlight = side === 'you' ? '#A8D5C4' : '#F0B7B6';
  return (
    <Animated.View
      {...(side === 'you' ? panResponder.panHandlers : {})}
      // On the web the key is a <button>: Enter, Space or a screen reader press it with a click that
      // has no pointer (detail 0), and that turns it too. Pointer taps are handled above.
      {...(side === 'you' && Platform.OS === 'web' ? { onClick: (e: any) => {
        if (e?.detail !== 0) return;
        Animated.spring(rotation, { toValue: initialAngle + 52, useNativeDriver: NATIVE_DRIVER, speed: 14, bounciness: 5 })
          .start(({ finished }) => { if (finished) onTurn?.(); });
      } } as any : {})}
      accessibilityRole={side === 'you' ? 'button' : undefined}
      accessibilityLabel={side === 'you' ? 'Drag to turn your key' : 'Rohan’s key, not turned yet'}
      accessibilityHint={side === 'you' ? 'Drag or tap the key to turn it.' : undefined}
      style={[
        styles.vaultKey,
        { transform: [{ rotate: angle }] },
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 180" preserveAspectRatio="xMidYMid meet">
        <Path d="M50 59 L50 162" fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" />
        <Path d="M50 121 L68 121 L68 132 L60 132 L60 142 L50 142" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M50 149 L39 149 L39 159 L50 159" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M50 64 L50 113" fill="none" stroke={highlight} strokeWidth="2" strokeLinecap="round" opacity="0.9" />
        <Circle cx="50" cy="40" r="19" fill="#EEF2E8" fillOpacity="0.25" stroke={color} strokeWidth="7" />
        <Circle cx="50" cy="40" r="9" fill="none" stroke={highlight} strokeWidth="3" />
        <Circle cx="28" cy="40" r="9" fill="#EEF2E8" fillOpacity="0.15" stroke={color} strokeWidth="5" />
        <Circle cx="72" cy="40" r="9" fill="#EEF2E8" fillOpacity="0.15" stroke={color} strokeWidth="5" />
        <Circle cx="50" cy="18" r="9" fill="#EEF2E8" fillOpacity="0.15" stroke={color} strokeWidth="5" />
      </Svg>
    </Animated.View>
  );
}

function WebLanding({ navigation, request }: any) {
  const scroller = useRef<any>(null);
  const offsets = useRef<Record<string, number>>({});
  const mark = (key: string) => (e: any) => { offsets.current[key] = e.nativeEvent.layout.y; };
  React.useEffect(() => {
    const section: string | undefined = request?.section;
    if (!section) return;
    // A page opened at /?section=how (or from another page's header) is not laid out yet: try again
    // for up to 3 seconds until the section's position is known.
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scroll = () => {
      if (section === 'top') return scroller.current?.scrollTo({ y: 0, animated: true });
      const y = offsets.current[section];
      if (y !== undefined) return scroller.current?.scrollTo({ y: y - 10, animated: true });
      if (++tries < 30) timer = setTimeout(scroll, 100);
    };
    scroll();
    return () => clearTimeout(timer);
  }, [request]);
  const signup = () => navigation.navigate('SignUp');
  const { width } = useLayout();
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <MarketingHeader />
      <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: 0 }}>
        {/* Hero */}
        <View style={styles.heroBand}>
          <View style={styles.wrap}>
            <View style={{ flexDirection: 'row', gap: 48, alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <View style={styles.eyebrow}><View style={styles.eyebrowDot} /><Text style={styles.eyebrowText}>A more thoughtful way to find your person</Text></View>
                <Text style={styles.h1} accessibilityRole="header">Sambandh{'\n'}Find with purpose.{'\n'}Connect with <Text style={styles.h1Accent}>trust.</Text></Text>
                <Text style={styles.lead}>Sambandh is a relationship platform for adults (18 and over) who are ready for meaningful, value-aligned connections. From self-reflection to conversations and next steps, we support you with tools, guidance and choices that respect your journey.</Text>
                <View style={{ flexDirection: 'row', gap: 14, marginTop: 28 }}>
                  <Button title="Start Your Journey" arrow full={false} onPress={signup} style={{ minWidth: 200 }} />
                  <Button title="Learn More" variant="ghost" icon="arrow-down" full={false} onPress={() => scroller.current?.scrollTo({ y: offsets.current.how || 700, animated: true })} style={{ minWidth: 150 }} />
                </View>
                <View style={styles.trust}>
                  {[['eye-outline', 'You choose what others see'], ['people-outline', 'Chat only when you both agree'], ['heart-outline', 'Meaningful connections']].map(([i, t]) => (
                    <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name={i as any} size={16} color={colors.primary} /><Text style={styles.trustText}>{t}</Text></View>
                  ))}
                </View>
              </View>
              <View style={styles.heroArt}>
                <Image source={require('../../../assets/photos/hero-wedding-hands.jpg')} style={{ width: '100%' as any, height: '100%' as any, borderRadius: 16 }} resizeMode="cover" accessibilityLabel="Two people holding hands at a wedding, the bride's hands with mehndi and red bangles" />
              </View>
            </View>
            <View style={[styles.featureRow]} onLayout={mark('features')}>
              {FEATURES.map((f) => (
                <View key={f.title} style={styles.feature}>
                  <View style={styles.featureIcon}><Ionicons name={f.icon} size={22} color={colors.primary} /></View>
                  <Text style={styles.featureTitle} accessibilityRole="header" {...H3}>{f.title}</Text>
                  <Text style={styles.featureText}>{f.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Journey path */}
        <View style={styles.section} onLayout={mark('how')}>
          <View style={styles.wrap}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View style={{ maxWidth: 560 }}>
                <Text style={styles.kicker}>YOUR JOURNEY</Text>
                <Text style={styles.h2} accessibilityRole="header" {...H2}>A thoughtful path{'\n'}to meaningful connections</Text>
                <Text style={styles.body}>From understanding yourself to building a real connection, Sambandh supports you at every stage. Once you are both connected, Setu takes you through eight shared stages, from your first conversations to a decision about marriage, at your own pace.</Text>
              </View>
              <Button title="Get started" variant="outline" arrow full={false} onPress={signup} />
            </View>
            <View style={{ flexDirection: 'row', marginTop: 48 }}>
              {PATH.map((p, i) => (
                <View key={p.title} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 12 }}>
                  <View style={styles.num}><Text style={styles.numText}>{i + 1}</Text></View>
                  <Text style={styles.pathTitle} accessibilityRole="header" {...H3}>{p.title}</Text>
                  <View style={styles.pathIcon}><Ionicons name={p.icon} size={24} color={colors.primary} /></View>
                  <Text style={styles.pathText}>{p.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Setu Guide */}
        <View style={[styles.section, { backgroundColor: colors.bgTint }]} onLayout={mark('approach')}>
          <View style={[styles.wrap, { flexDirection: 'row', gap: 56, alignItems: 'center' }]}>
            <View style={[styles.mock, width < 1200 && { width: 440 }]} {...DECORATIVE}>
              <View style={styles.mockBar}><View style={[styles.mockDot, { backgroundColor: '#F87171' }]} /><View style={[styles.mockDot, { backgroundColor: '#FBBF24' }]} /><View style={[styles.mockDot, { backgroundColor: '#34D399' }]} /></View>
              <View style={{ flexDirection: 'row', flex: 1 }}>
                <View style={styles.mockSide}>
                  <Logo tagline={false} size={22} />
                  {['Home', 'My Journey', 'Discover', 'Conversations', 'Guidance', 'Profile'].map((t, i) => <Text key={t} style={[styles.mockNav, i === 0 && styles.mockNavOn]}>{t}</Text>)}
                </View>
                <View style={{ flex: 1, padding: 16, gap: 10 }}>
                  <Text style={styles.mockH}>Your progress</Text>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.primarySoft }}><View style={{ width: '45%', height: 6, borderRadius: 3, backgroundColor: colors.primary }} /></View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>{['Self-Reflect · Done', 'Discover · Active', 'Chat · Next'].map((t) => <View key={t} style={styles.mockChip}><Text style={styles.mockChipText}>{t}</Text></View>)}</View>
                  <Text style={[styles.mockH, { marginTop: 8 }]}>Setu Guide suggests</Text>
                  {['Lifestyle and daily routines', 'Family values', 'Career and personal growth'].map((t) => <View key={t} style={styles.mockRow}><Ionicons name="chatbubble-outline" size={13} color={colors.primary} /><Text style={styles.mockRowText}>{t}</Text></View>)}
                </View>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.badge}><Text style={styles.badgeText}>SETU GUIDE</Text></View>
              <Text style={styles.h2} accessibilityRole="header" {...H2}>Guidance when you need it,{'\n'}choices always yours</Text>
              <Text style={styles.body}>Setu Guide is an automated guide. It helps you with conversation ideas, everyday questions, an understanding of each stage, and next-step guidance. Its suggestions can be wrong, and it never judges people or decides for you. You remain in control.</Text>
              {['Conversation prompts for meaningful discussions', 'Suggestions based on the interests and values you share', 'Ideas for the next step at each stage of your journey', 'Uses only the information you allow'].map((t) => (
                <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 14 }}><Ionicons name="checkmark" size={18} color={colors.primary} /><Text style={styles.check}>{t}</Text></View>
              ))}
            </View>
          </View>
        </View>

        {/* Two cards */}
        <View style={styles.section}>
          <View style={[styles.wrap, { flexDirection: 'row', gap: 24 }]}>
            {[
              { img: require('../../../assets/photos/card-reflection.jpg'), tag: 'READINESS', title: 'It starts with you', text: 'Before meeting others, take time to understand your own values, expectations and readiness. Private reflection helps you ask the right questions and feel more confident in your journey.', cta: 'Create your profile' },
              { img: require('../../../assets/photos/card-conversation.jpg'), tag: 'CONVERSATIONS', title: 'Go beyond the usual', text: "Move past surface-level chats with guided conversation prompts designed to help you understand each other's values, perspectives and life goals.", cta: 'Get started' },
            ].map((c) => (
              <View key={c.title} style={styles.bigCard}>
                <Image source={c.img} style={{ width: 170, height: 170, borderRadius: 16 }} resizeMode="cover" accessibilityIgnoresInvertColors {...DECORATIVE} />
                <View style={{ flex: 1 }}>
                  <View style={[styles.badge, { alignSelf: 'flex-start' }]}><Text style={styles.badgeText}>{c.tag}</Text></View>
                  <Text style={styles.cardTitle} accessibilityRole="header" {...H3}>{c.title}</Text>
                  <Text style={styles.cardText}>{c.text}</Text>
                  <TextLink title={c.cta} arrow onPress={signup} style={{ marginTop: 8 }} />
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Principles (no invented statistics or testimonials) */}
        <View style={[styles.section, { paddingTop: 0 }]} onLayout={mark('about')}>
          <View style={[styles.wrap, { flexDirection: 'row', gap: 24 }]}>
            {[
              { icon: 'lock-closed-outline', tag: 'PRIVACY', title: 'You decide what others see', text: 'You choose who sees your profile and what they see. Private reflections stay private unless you share them. You can pause, hide or take a break anytime.', cta: 'Read our Privacy Policy', slug: 'privacy-policy' },
              { icon: 'shield-checkmark-outline', tag: 'VERIFICATION', title: 'Verification, explained', text: 'Verification is optional. Our team looks at the document photos you upload. They are never shown to other members and are deleted once a decision is made.', cta: 'About verification', slug: 'about-verification' },
              { icon: 'people-outline', tag: 'COMMUNITY', title: 'Respect is the rule', text: 'Clear community guidelines, and block and report on every profile. Reports go to our team with the most serious first, and a person decides what happens.', cta: 'Community Guidelines', slug: 'community-guidelines' },
            ].map((c) => (
              <View key={c.title} style={styles.principle}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={styles.featureIconSm}><Ionicons name={c.icon as any} size={18} color={colors.primary} /></View>
                  <Text style={styles.kickerSm}>{c.tag}</Text>
                </View>
                <Text style={[styles.cardTitle, { fontSize: 19 }]} accessibilityRole="header" {...H3}>{c.title}</Text>
                <Text style={styles.cardText}>{c.text}</Text>
                <TextLink title={c.cta} arrow size={13} onPress={() => navigation.navigate('Info', { slug: c.slug })} style={{ marginTop: 6 }} />
              </View>
            ))}
          </View>
        </View>

        {/* CTA */}
        <View style={[styles.section, { paddingTop: 0 }]}>
          <View style={[styles.wrap, styles.cta]}>
            <View>
              <Text style={[styles.h2, { fontSize: 30, marginTop: 0 }]} accessibilityRole="header" {...H2}>Ready to begin your journey?</Text>
              <Text style={styles.body}>Take the first step towards a meaningful connection.</Text>
            </View>
            <Button title="Create your Profile" arrow full={false} onPress={signup} style={{ minWidth: 210 }} />
          </View>
        </View>

        <MarketingFooter />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  mobileScroll: { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 12 },
  mobileContent: { flexGrow: 1, width: '100%' as any, maxWidth: 390, alignSelf: 'center', justifyContent: 'center' },
  mobileHeader: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mobileBrand: { fontFamily: fonts.display, fontSize: 11, color: '#194B3B', marginTop: 2 },
  mobileTitle: { width: '112%' as any, maxWidth: 390, alignSelf: 'center', fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: '#173F32', textAlign: 'center', marginTop: 6, marginBottom: 32 },
  mobileCollage: { width: '100%' as any, maxWidth: 350, alignSelf: 'center', position: 'relative', marginTop: 2 },
  journeyHeading: { alignItems: 'center', marginBottom: 14, marginTop: 8 },
  journeyTitle: { fontFamily: fonts.display, fontSize: 17, lineHeight: 23, color: '#253C32', textAlign: 'center' },
  journeySubtitle: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: '#52635B', textAlign: 'center', marginTop: 2 },
  journeyCards: { gap: 7, paddingHorizontal: 2 },
  journeyCard: { borderWidth: 1, borderColor: 'rgba(40, 76, 62, 0.13)', borderRadius: 14, padding: 12, shadowColor: '#28392F', shadowOpacity: 0.15, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  journeyCardMint: { backgroundColor: '#DCEDE3', transform: [{ rotate: '-1.8deg' }, { translateX: -1 }] },
  journeyCardCream: { backgroundColor: '#FBF8F0', transform: [{ rotate: '1.2deg' }, { translateX: 1 }] },
  journeyCardPink: { backgroundColor: '#F6E0E5', transform: [{ rotate: '-1.4deg' }, { translateX: -1 }] },
  journeyCardTall: { paddingVertical: 13 },
  journeyCardFamily: { paddingVertical: 14, transform: [{ rotate: '1.5deg' }, { translateX: 1 }] },
  journeyCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  journeyCardTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: '#26392F' },
  journeyCardText: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 16, color: '#394A41', marginTop: 5 },
  journeyIconMint: { width: 38, height: 38, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
  journeyIconPink: { width: 38, height: 38, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.48)', alignItems: 'center', justifyContent: 'center' },
  journeyIconColumn: { alignItems: 'center', justifyContent: 'center', minWidth: 48, gap: 1 },
  concealedBadge: { fontFamily: fonts.medium, fontSize: 9, color: '#FFFFFF', backgroundColor: '#335C4C', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  previewButton: { minHeight: 32, borderWidth: 1, borderColor: '#B7CBBE', borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 9, backgroundColor: 'rgba(255,255,255,0.25)' },
  previewButtonText: { fontFamily: fonts.medium, fontSize: 11, color: '#425C4D' },
  promptPreview: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, fontStyle: 'italic', color: '#3E584B', marginTop: 9 },
  journeyActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  communityButton: { flex: 1, height: 42, borderRadius: 22, backgroundColor: '#0E5944', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, ...shadow.card },
  communityButtonPressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  communityButtonText: { fontFamily: fonts.semibold, fontSize: 12.5, color: '#FFFFFF' },
  skipButton: { width: 76, height: 42, borderRadius: 22, borderWidth: 1.5, borderColor: '#0E5944', backgroundColor: '#F8F5E9', alignItems: 'center', justifyContent: 'center' },
  skipButtonText: { fontFamily: fonts.semibold, fontSize: 12.5, color: '#0E5944' },
  dialScreen: { flex: 1, backgroundColor: '#07211C', alignItems: 'center', paddingHorizontal: 18, paddingTop: 22, paddingBottom: 34, overflow: 'hidden' },
  dialHeading: { alignItems: 'center', marginTop: 4 },
  dialEyebrow: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 2.2, color: '#E7C98A', textAlign: 'center' },
  dialTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: '#F8F1E1', textAlign: 'center', marginTop: 6 },
  dialSubtitle: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: '#D5DED3', textAlign: 'center', marginTop: 1 },
  dialBody: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', gap: 20 },
  dialCanvas: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: 16 },
  dialScoreLabel: { maxWidth: 320, fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 18, color: '#D9E2DA', textAlign: 'center' },
  dialFacet: { position: 'absolute', width: 92, height: 26, alignItems: 'center', justifyContent: 'center', zIndex: 4 },
  dialFacetText: { fontFamily: fonts.semibold, fontSize: 9.5, letterSpacing: 1.3, color: '#A9BFB2', backgroundColor: '#0A2822', paddingHorizontal: 5, borderRadius: 3 },
  dialFacetTextOn: { color: '#F6DFA6' },
  dialFacetDot: { position: 'absolute', bottom: -1, width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dialFacetDotOn: { backgroundColor: '#F6DFA6' },
  dialCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(248, 241, 225, 0.07)', borderWidth: 1, borderColor: 'rgba(231, 201, 138, 0.45)', zIndex: 3 },
  dialCenterEyebrow: { fontFamily: fonts.semibold, fontSize: 9.5, letterSpacing: 1.8, color: '#E7C98A', textAlign: 'center' },
  dialCenterText: { fontFamily: fonts.display, color: '#FBF5E8', textAlign: 'center', marginTop: 6 },
  dialCenterNote: { fontFamily: fonts.regular, fontSize: 10, color: '#9FB5A8', textAlign: 'center', marginTop: 6 },
  dialKnob: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: 6, paddingRight: 14, borderRadius: 26, borderWidth: 1, borderColor: 'rgba(231, 201, 138, 0.45)' },
  dialKnobFace: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E2C27E', borderWidth: 2, borderColor: '#F6E2B0', shadowColor: '#E7C98A', shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  dialKnobText: { fontFamily: fonts.semibold, fontSize: 12.5, color: '#F3E6C6' },
  dialActions: { width: '100%' as any, maxWidth: 300, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center' },
  dialSkipButton: { width: 76, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: '#C4B07D', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dialSkipText: { fontFamily: fonts.semibold, fontSize: 12, color: '#F6F1E5' },
  dialContinueButton: { flex: 1, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#F7F2E5', borderWidth: 1.5, borderColor: '#C4B07D', shadowColor: '#031E19', shadowOpacity: 0.3, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  dialContinueText: { fontFamily: fonts.semibold, fontSize: 13, color: '#174D41' },
  dialContinuePressed: { opacity: 0.88, transform: [{ scale: 0.94 }] },
  vaultScreen: { flex: 1, width: '100%' as any, backgroundColor: '#F8F5E9' },
  vaultScroll: { flex: 1, width: '100%' as any },
  vaultContent: { flexGrow: 1, width: '100%' as any, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 4, paddingBottom: 36 },
  vaultSafetyBadge: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFFDF7', borderWidth: 1, borderColor: '#E8DDD0' },
  vaultSafetyText: { fontFamily: fonts.medium, fontSize: 11.5, color: '#765F50' },
  vaultInstructionGroup: { width: '100%' as any, alignItems: 'center', marginTop: 5 },
  vaultInstruction: { width: '100%' as any, fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: '#4E5A51', textAlign: 'center' },
  vaultArtwork: { position: 'relative', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: -7, overflow: 'visible' },
  vaultKeyPosition: { position: 'absolute', justifyContent: 'center', alignItems: 'center', zIndex: 2 },
  vaultKey: { width: '100%' as any, height: '100%' as any },
  vaultTitle: { width: '100%' as any, fontFamily: fonts.display, fontSize: 22, lineHeight: 25, color: '#222B27', textAlign: 'center', marginTop: -3 },
  vaultSubtitle: { width: '100%' as any, fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17, color: '#2E3933', textAlign: 'center', marginTop: 3 },
  vaultSubtext: { width: '100%' as any, maxWidth: 340, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: '#545F56', textAlign: 'center', marginTop: 2 },
  vaultStatusCard: { width: '100%' as any, maxWidth: 360, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, paddingVertical: 8, marginTop: 10, borderRadius: 13, backgroundColor: '#FFFDF8', borderWidth: 1, borderColor: '#E7E1D5', shadowColor: '#314138', shadowOpacity: 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  vaultAvatars: { width: 52, height: 42, position: 'relative' },
  vaultAvatar: { position: 'absolute', top: 0, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5E5DC', borderWidth: 1, borderColor: '#F8F5E9' },
  vaultAvatarOne: { left: 0 },
  vaultAvatarTwo: { left: 14, backgroundColor: '#D9E1D9' },
  vaultStatusDetails: { flex: 1, gap: 1 },
  vaultNames: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: '#2D3831' },
  vaultStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  vaultStatusText: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: '#435047' },
  vaultActions: { width: '100%' as any, maxWidth: 330, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  vaultSkipButton: { height: 48 },
  vaultContinueButton: { flex: 1, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#0E5944', borderWidth: 1.5, borderColor: '#C4B07D', shadowColor: '#314138', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  vaultContinueText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },
  mobilePhoto: { position: 'absolute', padding: 3, backgroundColor: '#FFFEF8', shadowColor: '#2E3A31', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  mobilePhotoMain: { width: '52%' as any, height: '48%' as any, left: '3%' as any, top: '9%' as any, borderRadius: 13, zIndex: 2, transform: [{ rotate: '-8deg' }] },
  mobilePhotoTop: { width: '40%' as any, height: '37%' as any, right: '2%' as any, top: '2%' as any, borderRadius: 13, zIndex: 1, transform: [{ rotate: '7deg' }] },
  mobilePhotoLeft: { width: '36%' as any, height: '42%' as any, left: '5%' as any, bottom: '3%' as any, borderRadius: 999, zIndex: 4, transform: [{ rotate: '-7deg' }] },
  mobilePhotoRight: { width: '49%' as any, height: '48%' as any, right: '3%' as any, bottom: '6%' as any, borderRadius: 17, zIndex: 3, transform: [{ rotate: '6deg' }] },
  mobilePhotoImage: { width: '100%' as any, height: '100%' as any, borderRadius: 10 },
  mobilePhotoOval: { width: '100%' as any, height: '100%' as any, borderRadius: 999 },
  mobileBadge: { position: 'absolute', zIndex: 5, flexDirection: 'row', alignItems: 'center', gap: 2, borderWidth: 1, borderColor: 'rgba(36, 76, 62, 0.12)', paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6 },
  mobileBadgeText: { fontFamily: fonts.medium, fontSize: 9.5, color: '#28483C' },
  mobileBadgeFace: { left: 0, top: '3%' as any, backgroundColor: '#F3D5DC', transform: [{ rotate: '-6deg' }] },
  mobileBadgeAnonymous: { right: 0, top: '28%' as any, backgroundColor: '#D8E9DB', transform: [{ rotate: '5deg' }] },
  mobileBadgePressure: { left: '3%' as any, bottom: '16%' as any, backgroundColor: '#F3D5DC', transform: [{ rotate: '-5deg' }] },
  mobileBadgePrivacy: { right: '2%' as any, bottom: '5%' as any, backgroundColor: '#D8E9DB', transform: [{ rotate: '5deg' }] },
  getStarted: { height: 48, maxWidth: 350, width: '100%' as any, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 26, backgroundColor: '#0E5944', borderWidth: 1, borderColor: '#80A995', marginTop: 2, overflow: 'hidden', ...shadow.card },
  getStartedText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' },
  slideFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 26, backgroundColor: '#13704F' },
  slideShine: { position: 'absolute', top: -10, bottom: -10, width: 46, backgroundColor: 'rgba(255, 255, 255, 0.14)' },
  slideChevrons: { position: 'absolute', right: 18, flexDirection: 'row', alignItems: 'center' },
  slideKnob: { position: 'absolute', left: 4, top: 3, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F5E9', shadowColor: '#062A20', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  mobileLogin: { fontFamily: fonts.regular, fontSize: 13, color: '#273D34' },
  mobileAuthLinks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 6 },
  mobileLegal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, marginTop: 4 },
  heroBand: { backgroundColor: '#F1F6FE', paddingTop: 56, paddingBottom: 40 },
  wrap: { width: '100%' as any, maxWidth: 1200, alignSelf: 'center', paddingHorizontal: 32 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryLine, paddingHorizontal: 12, height: 30, marginBottom: 20 },
  eyebrowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  eyebrowText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.primary },
  h1: { fontFamily: fonts.bold, fontSize: 52, lineHeight: 58, color: colors.text, letterSpacing: -1 },
  h1Accent: { color: colors.primary, textDecorationLine: 'underline' },
  lead: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 28, color: colors.textSoft, marginTop: 22, maxWidth: 560 },
  trust: { flexDirection: 'row', gap: 24, marginTop: 28, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.border },
  trustText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSoft },
  heroArt: { flex: 1, height: 430, borderRadius: 22, padding: 10, backgroundColor: '#fff', ...shadow.elevated },
  featureRow: { flexDirection: 'row', gap: 20, marginTop: 56 },
  feature: { flex: 1, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 24, alignItems: 'center' },
  featureIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  featureIconSm: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, textAlign: 'center' },
  featureText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center', marginTop: 6 },
  section: { paddingVertical: 72, backgroundColor: '#fff' },
  kicker: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1, color: colors.primaryText, backgroundColor: colors.primarySoft, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  kickerSm: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1, color: colors.primaryText },
  h2: { fontFamily: fonts.bold, fontSize: 36, lineHeight: 44, color: colors.text, marginTop: 14, letterSpacing: -0.5 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26, color: colors.textSoft, marginTop: 12 },
  num: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.bold, fontSize: 13, color: '#fff' },
  pathTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, marginTop: 12 },
  pathIcon: { width: 60, height: 60, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginVertical: 16, backgroundColor: '#fff' },
  pathText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  mock: { width: 560, height: 360, backgroundColor: '#fff', borderRadius: 16, borderWidth: 8, borderColor: '#1E293B', overflow: 'hidden', ...shadow.modal },
  mockBar: { flexDirection: 'row', gap: 6, padding: 10, backgroundColor: colors.bgTint },
  mockDot: { width: 9, height: 9, borderRadius: 5 },
  mockSide: { width: 170, borderRightWidth: 1, borderRightColor: colors.border, padding: 14, gap: 10 },
  mockNav: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSoft, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 },
  mockNavOn: { backgroundColor: colors.primarySoft, color: colors.primary },
  mockH: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  mockChip: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  mockChipText: { fontFamily: fonts.medium, fontSize: 10.5, color: colors.primary },
  mockRow: { flexDirection: 'row', gap: 8, alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 8 },
  mockRowText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.textSoft },
  badge: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start' },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, color: colors.primaryText },
  check: { fontFamily: fonts.regular, fontSize: 16, color: colors.textSoft },
  bigCard: { flex: 1, flexDirection: 'row', gap: 24, alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 24, backgroundColor: '#fff', ...shadow.card },
  cardTitle: { fontFamily: fonts.bold, fontSize: 24, color: colors.text, marginTop: 10 },
  cardText: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.muted, marginTop: 8 },
  principle: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 24, backgroundColor: '#FBFCFE' },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 40, backgroundColor: '#fff', ...shadow.card },
});
