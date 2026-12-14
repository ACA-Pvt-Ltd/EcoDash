import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/context/AuthContext';
import { API_URL, ENDPOINTS, COLORS } from '@/constants/config';
import { useAppConfig } from '@/context/AppConfigContext';
import { router } from 'expo-router';
import DateTimeField from '@/components/DateTimeField';
import { PICKUP_PREFERENCES } from '@/utils/labels';
import { MAX_VIDEO_BYTES, MediaUploadError, uploadOfferMedia } from '@/services/offerMedia';

interface MediaAsset {
  uri: string;
  type: 'image' | 'video';
  name: string;
  mimeType: string;
  size?: number | null;
}

export default function CreateOfferScreen() {
  const { token } = useAuth();
  const { wasteCategories, maxOfferImages } = useAppConfig();
  const [loading, setLoading] = useState(false);
  // 0..1 while photos and the video upload; null otherwise
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Form state
  const [wasteType, setWasteType] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [description, setDescription] = useState('');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pickupPreference, setPickupPreference] = useState('anytime');
  const [availableFrom, setAvailableFrom] = useState(new Date());
  const [availableUntil, setAvailableUntil] = useState<Date | null>(null);

  // Media state
  const [images, setImages] = useState<MediaAsset[]>([]);
  const [video, setVideo] = useState<MediaAsset | null>(null);

  const resetForm = () => {
    setWasteType('');
    setQuantity('');
    setUnit('kg');
    setDescription('');
    setExpectedPrice('');
    setAddress('');
    setCity('');
    setPickupPreference('anytime');
    setAvailableFrom(new Date());
    setAvailableUntil(null);
    setImages([]);
    setVideo(null);
  };

  const requestPermission = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to your photo library.');
      return false;
    }
    return true;
  };

  const pickImages = async () => {
    if (images.length >= maxOfferImages) {
      Alert.alert('Limit Reached', 'You can add up to 5 photos.');
      return;
    }
    const hasPermission = await requestPermission();
    if (!hasPermission) return;

    const remaining = maxOfferImages - images.length;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.8,
    });

    if (!result.canceled) {
      const picked: MediaAsset[] = result.assets.map(a => ({
        uri: a.uri,
        type: 'image',
        name: a.fileName || `photo_${Date.now()}.jpg`,
        mimeType: a.mimeType || 'image/jpeg',
        size: a.fileSize,
      }));
      setImages(prev => [...prev, ...picked].slice(0, 5));
    }
  };

  const pickVideo = async () => {
    const hasPermission = await requestPermission();
    if (!hasPermission) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsMultipleSelection: false,
      videoMaxDuration: 60,
      quality: 1,
    });

    if (!result.canceled && result.assets[0]) {
      const a = result.assets[0];
      if (a.fileSize && a.fileSize > MAX_VIDEO_BYTES) {
        Alert.alert('Video too large', 'Please choose a video under 100 MB, or a shorter clip.');
        return;
      }
      setVideo({
        uri: a.uri,
        type: 'video',
        name: a.fileName || `video_${Date.now()}.mp4`,
        mimeType: a.mimeType || 'video/mp4',
        size: a.fileSize,
      });
    }
  };

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  // A server from before direct uploads takes the files with the offer
  const createWithFiles = () => {
    const formData = new FormData();
    formData.append('wasteType', wasteType);
    formData.append('quantity', JSON.stringify({ value: parseFloat(quantity), unit }));
    formData.append('description', description.trim());
    formData.append('expectedPrice', String(parseFloat(expectedPrice)));
    formData.append('location', JSON.stringify({ address: address.trim(), city: city.trim() }));
    formData.append('pickupPreference', pickupPreference || 'anytime');
    formData.append('availableFrom', availableFrom.toISOString());
    if (availableUntil) {
      formData.append('availableUntil', availableUntil.toISOString());
    }

    images.forEach(img => {
      formData.append('images', {
        uri: img.uri,
        name: img.name,
        type: img.mimeType,
      } as any);
    });

    if (video) {
      formData.append('video', {
        uri: video.uri,
        name: video.name,
        type: video.mimeType,
      } as any);
    }

    return fetch(`${API_URL}${ENDPOINTS.USER_CREATE_OFFER}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'multipart/form-data',
      },
      body: formData,
    });
  };

  const handleCreateOffer = async () => {
    if (!wasteType) {
      Alert.alert('Error', 'Please select a waste type');
      return;
    }
    if (!quantity || isNaN(parseFloat(quantity)) || parseFloat(quantity) <= 0) {
      Alert.alert('Error', 'Please enter a valid quantity greater than 0');
      return;
    }
    if (!expectedPrice || isNaN(parseFloat(expectedPrice)) || parseFloat(expectedPrice) <= 0) {
      Alert.alert('Error', 'Please enter a valid price greater than 0');
      return;
    }
    if (!address.trim()) {
      Alert.alert('Error', 'Please enter your address');
      return;
    }
    if (!city.trim()) {
      Alert.alert('Error', 'Please enter your city');
      return;
    }

    setLoading(true);

    try {
      // Photos and the video go straight to Cloudinary; the offer gets their links
      const media = await uploadOfferMedia({
        signatureEndpoint: ENDPOINTS.USER_OFFER_MEDIA_SIGNATURE,
        images,
        video,
        onProgress: setUploadProgress,
      });
      setUploadProgress(null);

      const response = media
        ? await fetch(`${API_URL}${ENDPOINTS.USER_CREATE_OFFER}`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              wasteType,
              quantity: { value: parseFloat(quantity), unit },
              description: description.trim(),
              expectedPrice: parseFloat(expectedPrice),
              location: { address: address.trim(), city: city.trim() },
              pickupPreference: pickupPreference || 'anytime',
              availableFrom: availableFrom.toISOString(),
              ...(availableUntil ? { availableUntil: availableUntil.toISOString() } : {}),
              imageUrls: media.imageUrls,
              videoUrl: media.videoUrl,
            }),
          })
        : await createWithFiles();

      const data = await response.json();

      if (data.success) {
        resetForm();
        Alert.alert(
          'Success',
          'Your waste offer has been created successfully!',
          [
            { text: 'View Offers', onPress: () => router.push('/(tabs)/offers' as any) },
            { text: 'Create Another', style: 'cancel' },
          ]
        );
      } else {
        Alert.alert('Error', data.message || 'Failed to create offer');
      }
    } catch (error: any) {
      if (error instanceof MediaUploadError) {
        Alert.alert('Upload failed', error.message);
      } else {
        console.error('Error creating offer:', error);
        Alert.alert('Error', 'Failed to create offer. Please try again.');
      }
    } finally {
      setUploadProgress(null);
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.push('/(tabs)/offers' as any)}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Create Waste Offer</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Android doesn't resize the screen for the keyboard (edge to edge), so without
          this the Create Offer button stays hidden behind it */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.scrollView}>
        {/* Waste Type Selection */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Waste Type <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.wasteTypeGrid}>
            {wasteCategories.map((type) => (
              <TouchableOpacity
                key={type.value}
                style={[
                  styles.wasteTypeCard,
                  wasteType === type.value && {
                    backgroundColor: type.color + '20',
                    borderColor: type.color,
                    borderWidth: 2,
                  },
                ]}
                onPress={() => setWasteType(type.value)}
              >
                <Text style={styles.wasteTypeIcon}>{type.icon}</Text>
                <Text
                  style={[
                    styles.wasteTypeLabel,
                    wasteType === type.value && { color: type.color, fontWeight: 'bold' },
                  ]}
                >
                  {type.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Quantity */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Quantity <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.quantityRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Enter quantity"
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="decimal-pad"
            />
            <View style={styles.unitSelector}>
              <TouchableOpacity
                style={[styles.unitButton, unit === 'kg' && styles.unitButtonActive]}
                onPress={() => setUnit('kg')}
              >
                <Text style={[styles.unitText, unit === 'kg' && styles.unitTextActive]}>kg</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.unitButton, unit === 'pieces' && styles.unitButtonActive]}
                onPress={() => setUnit('pieces')}
              >
                <Text style={[styles.unitText, unit === 'pieces' && styles.unitTextActive]}>
                  pieces
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Expected Price */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Expected Price (LKR) <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.inputContainer}>
            <Ionicons name="cash-outline" size={20} color="#7F8C8D" />
            <TextInput
              style={[styles.input, { flex: 1, marginLeft: 8 }]}
              placeholder="Enter your asking price"
              value={expectedPrice}
              onChangeText={setExpectedPrice}
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        {/* Description */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Description (Optional)</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Describe the condition and details of your waste..."
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />
        </View>

        {/* Photos */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Photos{' '}
            <Text style={styles.hint}>({images.length}/{maxOfferImages})</Text>
          </Text>
          <View style={styles.mediaGrid}>
            {images.map((img, index) => (
              <View key={index} style={styles.mediaThumbnail}>
                <Image source={{ uri: img.uri }} style={styles.thumbnailImage} />
                <TouchableOpacity
                  style={styles.removeMediaBtn}
                  onPress={() => removeImage(index)}
                >
                  <Ionicons name="close-circle" size={20} color="#E74C3C" />
                </TouchableOpacity>
              </View>
            ))}
            {images.length < maxOfferImages && (
              <TouchableOpacity style={styles.addMediaBtn} onPress={pickImages}>
                <Ionicons name="camera-outline" size={28} color="#7F8C8D" />
                <Text style={styles.addMediaText}>Add Photo</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Video */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Video{' '}
            <Text style={styles.hint}>(1 max · up to 60s)</Text>
          </Text>
          {video ? (
            <View style={styles.videoRow}>
              <Ionicons name="videocam" size={24} color="#2ECC71" />
              <Text style={styles.videoName} numberOfLines={1}>{video.name}</Text>
              <TouchableOpacity onPress={() => setVideo(null)}>
                <Ionicons name="close-circle" size={22} color="#E74C3C" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.addVideoBtn} onPress={pickVideo}>
              <Ionicons name="videocam-outline" size={28} color="#7F8C8D" />
              <Text style={styles.addMediaText}>Add Video</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Location */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Location <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.inputContainer}>
            <Ionicons name="home-outline" size={20} color="#7F8C8D" />
            <TextInput
              style={[styles.input, { flex: 1, marginLeft: 8 }]}
              placeholder="House/Street address"
              value={address}
              onChangeText={setAddress}
            />
          </View>
          <View style={[styles.inputContainer, { marginTop: 12 }]}>
            <Ionicons name="location-outline" size={20} color="#7F8C8D" />
            <TextInput
              style={[styles.input, { flex: 1, marginLeft: 8 }]}
              placeholder="City"
              value={city}
              onChangeText={setCity}
            />
          </View>
        </View>

        {/* Availability */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Availability</Text>

          <Text style={styles.label}>Available From</Text>
          <DateTimeField
            value={availableFrom}
            onChange={setAvailableFrom}
            style={styles.dateButton}
            testID="available-from"
          >
            <Ionicons name="calendar-outline" size={20} color="#2ECC71" />
            <Text style={styles.dateText}>
              {availableFrom.toLocaleDateString()}{' '}
              {availableFrom.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </DateTimeField>

          <Text style={[styles.label, { marginTop: 16 }]}>Available Until (Optional)</Text>
          <DateTimeField
            value={availableUntil}
            onChange={setAvailableUntil}
            minimumDate={availableFrom}
            style={styles.dateButton}
            testID="available-until"
          >
            <Ionicons name="calendar-outline" size={20} color="#2ECC71" />
            <Text style={styles.dateText}>
              {availableUntil
                ? `${availableUntil.toLocaleDateString()} ${availableUntil.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'No end date'}
            </Text>
          </DateTimeField>

          {availableUntil && (
            <TouchableOpacity
              style={styles.clearButton}
              onPress={() => setAvailableUntil(null)}
            >
              <Text style={styles.clearButtonText}>Clear End Date</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Pickup Preferences */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pickup Time Preference (Optional)</Text>
          <View style={styles.pickupGrid}>
            {PICKUP_PREFERENCES.map((option) => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.pickupCard,
                  pickupPreference === option.value && styles.pickupCardActive,
                ]}
                onPress={() => setPickupPreference(option.value)}
              >
                <Text style={styles.pickupIcon}>{option.icon}</Text>
                <Text
                  style={[
                    styles.pickupLabel,
                    pickupPreference === option.value && styles.pickupLabelActive,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Create Button */}
        <TouchableOpacity
          style={[styles.createButton, loading && styles.createButtonDisabled]}
          onPress={handleCreateOffer}
          disabled={loading}
        >
          {loading ? (
            <>
              <ActivityIndicator color="#fff" />
              {uploadProgress !== null && (
                <Text style={styles.createButtonText}>Uploading {Math.round(uploadProgress * 100)}%</Text>
              )}
            </>
          ) : (
            <>
              <Ionicons name="add-circle-outline" size={20} color="#fff" />
              <Text style={styles.createButtonText}>Create Offer</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.bottomPadding} />
      </ScrollView>
      </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#2ECC71',
  },
  container: {
    flex: 1,
    backgroundColor: '#F5F6FA',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 30,
    backgroundColor: COLORS.primary,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  section: {
    backgroundColor: '#fff',
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2C3E50',
    marginBottom: 12,
  },
  required: {
    color: '#E74C3C',
  },
  hint: {
    fontSize: 13,
    fontWeight: '400',
    color: '#7F8C8D',
  },
  wasteTypeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  wasteTypeCard: {
    width: '30%',
    aspectRatio: 1,
    backgroundColor: '#F5F6FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  wasteTypeIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  wasteTypeLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2C3E50',
    textAlign: 'center',
  },
  quantityRow: {
    flexDirection: 'row',
    gap: 12,
  },
  unitSelector: {
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  unitButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#F5F6FA',
  },
  unitButtonActive: {
    backgroundColor: '#2ECC71',
  },
  unitText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7F8C8D',
  },
  unitTextActive: {
    color: '#fff',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F6FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  input: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#2C3E50',
    backgroundColor: '#F5F6FA',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  textArea: {
    height: 100,
    paddingTop: 12,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mediaThumbnail: {
    width: 80,
    height: 80,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  removeMediaBtn: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#fff',
    borderRadius: 10,
  },
  addMediaBtn: {
    width: 80,
    height: 80,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E8E8E8',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F6FA',
  },
  addVideoBtn: {
    height: 70,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E8E8E8',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F6FA',
    gap: 4,
  },
  addMediaText: {
    fontSize: 11,
    color: '#7F8C8D',
    fontWeight: '600',
    marginTop: 4,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FFF4',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2ECC71',
  },
  videoName: {
    flex: 1,
    fontSize: 13,
    color: '#2C3E50',
    fontWeight: '500',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2C3E50',
    marginBottom: 8,
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F5F6FA',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E8E8E8',
  },
  dateText: {
    fontSize: 14,
    color: '#2C3E50',
    fontWeight: '500',
  },
  clearButton: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  clearButtonText: {
    fontSize: 13,
    color: '#E74C3C',
    fontWeight: '600',
  },
  pickupGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  pickupCard: {
    width: '30%',
    aspectRatio: 1.2,
    backgroundColor: '#F5F6FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8E8E8',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  pickupCardActive: {
    backgroundColor: '#2ECC71' + '20',
    borderColor: '#2ECC71',
    borderWidth: 2,
  },
  pickupIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  pickupLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2C3E50',
    textAlign: 'center',
  },
  pickupLabelActive: {
    color: '#2ECC71',
    fontWeight: 'bold',
  },
  createButton: {
    flexDirection: 'row',
    backgroundColor: '#2ECC71',
    marginHorizontal: 20,
    marginTop: 24,
    paddingVertical: 16,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#2ECC71',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  createButtonDisabled: {
    backgroundColor: '#95A5A6',
  },
  createButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  bottomPadding: {
    height: 40,
  },
});
