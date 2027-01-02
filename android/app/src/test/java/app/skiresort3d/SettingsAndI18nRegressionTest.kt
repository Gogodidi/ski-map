package app.skiresort3d

import app.skiresort3d.data.model.AppLocale
import app.skiresort3d.data.model.AppSettings
import app.skiresort3d.data.model.RecordingActivity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.ui.i18n.appStringsFor
import app.skiresort3d.data.safety.SosMessageBuilder
import app.skiresort3d.ui.ar.arPeakStringsFor
import app.skiresort3d.ui.i18n.rideStringsFor
import app.skiresort3d.ui.resorts.resortSortStringsFor
import app.skiresort3d.ui.safety.familyStringsFor
import app.skiresort3d.ui.settings.garminStringsFor
import app.skiresort3d.ui.team.meetupStringsFor
import app.skiresort3d.ui.team.ropeStringsFor
import app.skiresort3d.ui.team.teamStringsFor
import app.skiresort3d.ui.trips.tripStringsFor
import app.skiresort3d.ui.update.updateStringsFor
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

class SettingsAndI18nRegressionTest {

    @Test
    fun appLocaleRoundTripsStorageAndResolvesSystemLocales() {
        for (locale in AppLocale.entries) {
            assertEquals(locale, AppLocale.fromStorage(locale.storageValue))
        }
        assertEquals(AppLocale.SYSTEM, AppLocale.fromStorage(null))
        assertEquals(AppLocale.SYSTEM, AppLocale.fromStorage("unknown"))

        assertEquals("zh-TW", AppLocale.ZH_TW.resolveLocaleCode(Locale.ENGLISH))
        assertEquals("ja", AppLocale.JA.resolveLocaleCode(Locale.ENGLISH))
        assertEquals("en", AppLocale.EN.resolveLocaleCode(Locale.JAPANESE))

        assertEquals("ja", AppLocale.SYSTEM.resolveLocaleCode(Locale.JAPANESE))
        assertEquals("zh-TW", AppLocale.SYSTEM.resolveLocaleCode(Locale.TRADITIONAL_CHINESE))
        assertEquals("en", AppLocale.SYSTEM.resolveLocaleCode(Locale.ENGLISH))
        assertEquals("fr", AppLocale.SYSTEM.resolveLocaleCode(Locale.CANADA_FRENCH))
        assertEquals("en", AppLocale.SYSTEM.resolveLocaleCode(Locale.GERMAN))
    }

    @Test
    fun unitSystemRoundTripsAndDefaultsToMetric() {
        assertEquals(UnitSystem.METRIC, UnitSystem.fromStorage("metric"))
        assertEquals(UnitSystem.IMPERIAL, UnitSystem.fromStorage("imperial"))
        assertEquals(UnitSystem.METRIC, UnitSystem.fromStorage(null))
        assertEquals(UnitSystem.METRIC, UnitSystem.fromStorage("bogus"))
    }

    @Test
    fun appSettingsHasExpectedDefaults() {
        val defaults = AppSettings()
        assertEquals(AppLocale.SYSTEM, defaults.locale)
        assertEquals(UnitSystem.METRIC, defaults.unitSystem)
        assertEquals(5.0, defaults.nearestRadiusKm, 1e-6)
        assertEquals(1, defaults.recordingIntervalSec)
        assertEquals(50, defaults.offRouteThresholdM)
        assertTrue(defaults.keepScreenOnNav)
        assertEquals("ski", defaults.recordingActivity)
    }

    @Test
    fun recordingActivityKeepsTheLastChoiceAndDefaultsToSkiing() {
        assertEquals("hike", RecordingActivity.fromStorage("hike"))
        assertEquals("ski", RecordingActivity.fromStorage("ski"))
        assertEquals("ski", RecordingActivity.fromStorage(null))
        assertEquals("ski", RecordingActivity.fromStorage("bogus"))
    }

    @Test
    fun appStringsProvideNonBlankCopyAndWorkingFormattersForAllLocales() {
        for (code in listOf("zh-TW", "ja", "en", "fr", "unknown-fallback")) {
            val s = appStringsFor(code)
            assertTrue("$code appTitle", s.appTitle.isNotBlank())
            assertTrue("$code tabResorts", s.tabResorts.isNotBlank())
            assertTrue("$code tabExplore", s.tabExplore.isNotBlank())
            assertTrue("$code tabRecords", s.tabRecords.isNotBlank())
            assertTrue("$code tabTeam", s.tabTeam.isNotBlank())
            assertTrue("$code searchPlaceholder", s.searchPlaceholder.isNotBlank())
            assertTrue("$code navStartBtn", s.navStartBtn.isNotBlank())
            assertTrue("$code teamShowQrBtn", s.teamShowQrBtn.isNotBlank())

            // Exercise every formatter lambda
            assertTrue(s.resortsCountLabel(81).contains("81"))
            assertTrue(s.routeCountLabel(4).contains("4"))
            assertTrue(s.devPackNotBundledMessage("Niseko", "niseko-united").contains("niseko-united"))
            assertTrue(s.settingsPackInfoBody("thin", 0, 81).contains("81"))
            assertTrue(s.distanceAway("2.5 km").contains("2.5 km"))
            assertTrue(s.nearestCandidatesSubtitle("5 km").contains("5 km"))
            assertTrue(s.autoOpenedResortToast("Niseko", "1.2 km").contains("Niseko"))
            assertTrue(s.outOfResortRangeBody("Niseko", "800 km", "10 km").contains("800 km"))
            assertTrue(s.importSuccessToast("Run", 120).contains("120"))
            assertTrue(s.navOffRouteAlert("75 m").contains("75 m"))
            assertTrue(s.routeSavedToast("Ridge").contains("Ridge"))
            assertTrue(s.teamRouteUpdatedBanner(3).contains("3"))
        }
    }

    /** Each text set picks its language by itself, and a missing branch would silently show another language. */
    @Test
    fun everyTextSetSpeaksFrench() {
        assertEquals("Stations", appStringsFor("fr").tabResorts)
        assertEquals("Descente 3", rideStringsFor("fr").runName(3))
        assertEquals("1 descente", rideStringsFor("fr").runsCount(1))
        assertEquals("Séjours", tripStringsFor("fr").tab)
        assertEquals("Coéquipiers", teamStringsFor("fr").members)
        // Notifications get the phone's whole language tag
        assertEquals("Rendez-vous", meetupStringsFor("fr-FR").title)
        assertEquals("ven. 5/2", meetupStringsFor("fr").dayName(LocalDate.of(2027, 2, 5), LocalDate.of(2027, 1, 2)))
        assertEquals("Perdu", ropeStringsFor("fr").lost)
        assertEquals("Retour prévu", familyStringsFor("fr").title)
        assertEquals("Montre Garmin", garminStringsFor("fr").title)
        assertEquals("Trier par", resortSortStringsFor("fr").sortBy)
        assertEquals("Mises à jour automatiques", updateStringsFor("fr").settingTitle)
        assertEquals("Derrière une crête", arPeakStringsFor("fr").occludedBadge)
        assertTrue(SosMessageBuilder.buildSosMessage("La Plagne", null, null, null, null, 72, 0L, "fr").startsWith("[SOS URGENCE]"))
    }
}
