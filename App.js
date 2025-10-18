import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Vibration,
  Alert,
  TextInput,
  ActivityIndicator,
} from "react-native";
import MapView, { Marker, Circle } from "react-native-maps";
import * as Location from "expo-location";
import { Audio } from "expo-av";

export default function App() {
  const [location, setLocation] = useState(null);
  const [destination, setDestination] = useState(null);
  const [alertRadius, setAlertRadius] = useState(50); // numeric radius used for checks (meters)
  const [radiusText, setRadiusText] = useState("50"); // text input for smooth typing
  const [distance, setDistance] = useState(null);
  const [soundObj, setSoundObj] = useState(null);
  const [address, setAddress] = useState(""); // current reverse-geocoded address
  const [alertTriggered, setAlertTriggered] = useState(false);

  // Load audio once and configure audio mode
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          staysActiveInBackground: true,
          playsInSilentModeIOS: true, // play in silent on iOS
          shouldDuckAndroid: false,
          playThroughEarpieceAndroid: false,
        });

        const { sound } = await Audio.Sound.createAsync(
          require("./assets/alert.mp3")
        ); // ensure assets/alert.mp3 exists
        if (mounted) {
          setSoundObj(sound);
        }
      } catch (e) {
        console.warn("Error loading alert sound:", e);
      }
    })();

    return () => {
      mounted = false;
      if (soundObj) {
        soundObj.unloadAsync().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once

  // Request location and start watching
  useEffect(() => {
    let subscriber = null;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          Alert.alert("Permission Denied", "Location permission is required!");
          return;
        }

        const loc = await Location.getCurrentPositionAsync({});
        setLocation(loc.coords);

        subscriber = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 5000 },
          (pos) => {
            setLocation(pos.coords);
          }
        );
      } catch (err) {
        console.warn("Location error:", err);
      }
    })();

    return () => {
      if (subscriber && subscriber.remove) subscriber.remove();
    };
  }, []);

  // Reverse geocode current address whenever location updates
  useEffect(() => {
    (async () => {
      try {
        if (location) {
          const res = await Location.reverseGeocodeAsync(location);
          if (res && res[0]) {
            const p = res[0];
            const pieces = [];
            if (p.name) pieces.push(p.name);
            if (p.street) pieces.push(p.street);
            if (p.city) pieces.push(p.city);
            if (p.region) pieces.push(p.region);
            setAddress(pieces.join(", "));
          } else {
            setAddress("");
          }
        }
      } catch (e) {
        console.warn("Reverse geocode error:", e);
      }
    })();
  }, [location]);

  // Monitor distance and trigger alert (only once per set destination unless reset)
  useEffect(() => {
    if (!location || !destination || alertTriggered) return;

    const dist = getDistance(location, destination); // meters
    setDistance(dist);

    if (dist <= alertRadius) {
      triggerAlert();
      setAlertTriggered(true);
    }
  }, [location, destination, alertRadius, alertTriggered]);

  // Haversine distance (meters)
  const getDistance = (loc1, loc2) => {
    if (!loc1 || !loc2) return 0;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(loc2.latitude - loc1.latitude);
    const dLon = toRad(loc2.longitude - loc1.longitude);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(loc1.latitude)) *
        Math.cos(toRad(loc2.latitude)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // Trigger vibration + sound + alert popup
  const triggerAlert = async () => {
    try {
      Vibration.vibrate(1500);
    } catch (e) {
      /* ignore */
    }

    try {
      if (soundObj) {
        // ensure play from start
        await soundObj.replayAsync();
      } else {
        console.warn("Sound not loaded yet.");
      }
    } catch (e) {
      console.warn("Error playing sound:", e);
    }

    Alert.alert("Destination Reached!", "You have arrived at your stop.");
  };

  // Handler when user long-presses to set destination
  const onMapLongPress = (e) => {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setDestination({ latitude, longitude });
    setAlertTriggered(false); // reset trigger for new destination
    Alert.alert("Destination set", "Long press location set as your stop.");
  };

  if (!location) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007BFF" />
        <Text>Getting your location...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Address overlay */}
      <View style={styles.addressCard}>
        <Text style={styles.addressText}>📍 {address || "Locating..."}</Text>
      </View>

      {/* Radius input (top) */}
      <View style={styles.radiusContainer}>
        <Text style={styles.radiusLabel}>Alert Radius (m):</Text>
        <TextInput
          style={styles.radiusInput}
          keyboardType="numeric"
          value={radiusText}
          onChangeText={(text) => {
            // allow digits only, keep text state for smooth typing
            const cleaned = text.replace(/\D/g, "");
            setRadiusText(cleaned);
            const num = cleaned ? parseInt(cleaned, 10) : 0;
            if (!isNaN(num) && num > 0) {
              setAlertRadius(num);
            } else {
              // if empty, set to 0 but keep alertRadius unchanged unless needed
              setAlertRadius(0);
            }
          }}
          placeholder="e.g. 50"
        />
      </View>

      <MapView
        style={styles.map}
        onLongPress={onMapLongPress}
        region={{
          latitude: location.latitude,
          longitude: location.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }}
        showsMyLocationButton
      >
        {/* Custom large current location marker */}
        <Marker coordinate={location} tracksViewChanges={false}>
          <View style={styles.currentMarker}>
            <View style={styles.innerCircle} />
          </View>
        </Marker>

        {/* Destination and its circle */}
        {destination && (
          <>
            <Marker coordinate={destination} title="Destination" pinColor="blue" />
            <Circle
              center={destination}
              radius={alertRadius}
              strokeColor="rgba(0,150,255,0.8)"
              fillColor="rgba(0,150,255,0.15)"
            />
          </>
        )}
      </MapView>

      {/* Info card bottom */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>🚌 Sleep Alert Travel Assistant</Text>
        <Text style={styles.infoText}>Long-press on the map to set your stop</Text>
        {destination && (
          <Text style={styles.distanceText}>
            You’re {(distance / 1000).toFixed(2)} km away
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },

  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },

  // Address overlay
  addressCard: {
    position: "absolute",
    top: 40,
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    zIndex: 10,
  },
  addressText: { color: "#fff", fontWeight: "600", fontSize: 14 },

  // Radius input (top-left)
  radiusContainer: {
    position: "absolute",
    top: 100,
    left: 16,
    backgroundColor: "rgba(255,255,255,0.95)",
    padding: 8,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    zIndex: 10,
    elevation: 4,
  },
  radiusLabel: { fontSize: 13, marginRight: 8 },
  radiusInput: {
    width: 80,
    height: 36,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 6,
    paddingHorizontal: 8,
    textAlign: "center",
    fontSize: 14,
  },

  // Info card bottom
  infoCard: {
    position: "absolute",
    bottom: 28,
    left: 16,
    right: 16,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: 14,
    padding: 12,
    elevation: 6,
    alignItems: "center",
  },
  infoTitle: { fontWeight: "700", fontSize: 15, marginBottom: 6 },
  infoText: { fontSize: 13, color: "#444" },
  distanceText: { marginTop: 8, fontSize: 14, color: "#007BFF", fontWeight: "700" },

  // Custom current location marker styles
  currentMarker: {
    height: 46,
    width: 46,
    borderRadius: 23,
    backgroundColor: "rgba(0,122,255,0.25)", // outer halo
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(0,122,255,0.9)",
  },
  innerCircle: {
    height: 20,
    width: 20,
    borderRadius: 10,
    backgroundColor: "#007AFF", // solid inner dot
  },
});
