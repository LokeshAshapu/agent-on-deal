export interface SeedIndiaLocationState {
  code: string;
  name: string;
  slug: string;
  cities: Array<{
    name: string;
    slug: string;
    lat: number;
    lng: number;
    isPopular?: boolean;
    localities: string[];
  }>;
}

export const INDIA_STATES_AND_CITIES: SeedIndiaLocationState[] = [
  {
    code: 'AP',
    name: 'Andhra Pradesh',
    slug: 'andhra-pradesh',
    cities: [
      { name: 'Visakhapatnam', slug: 'visakhapatnam', lat: 17.6868, lng: 83.2185, isPopular: true, localities: ['MVP Colony', 'Madhurawada', 'Rushikonda'] },
      { name: 'Vijayawada', slug: 'vijayawada', lat: 16.5062, lng: 80.648, localities: ['Benz Circle', 'Gollapudi', 'Poranki'] },
      { name: 'Guntur', slug: 'guntur', lat: 16.3067, lng: 80.4365, localities: ['Brodipet', 'Arundelpet'] },
      { name: 'Tirupati', slug: 'tirupati', lat: 13.6288, lng: 79.4192, localities: ['Tiruchanoor', 'Renigunta Road'] },
    ],
  },
  {
    code: 'AR',
    name: 'Arunachal Pradesh',
    slug: 'arunachal-pradesh',
    cities: [
      { name: 'Itanagar', slug: 'itanagar', lat: 27.0844, lng: 93.6053, localities: ['Naharlagun', 'Ganga Market'] },
      { name: 'Pasighat', slug: 'pasighat', lat: 28.066, lng: 95.326, localities: ['Mirbuk', 'Balek'] },
    ],
  },
  {
    code: 'AS',
    name: 'Assam',
    slug: 'assam',
    cities: [
      { name: 'Guwahati', slug: 'guwahati', lat: 26.1445, lng: 91.7362, isPopular: true, localities: ['GS Road', 'Beltola', 'Zoo Road'] },
      { name: 'Silchar', slug: 'silchar', lat: 24.8333, lng: 92.7789, localities: ['Tarapur', 'Ambikapatty'] },
      { name: 'Dibrugarh', slug: 'dibrugarh', lat: 27.4728, lng: 94.912, localities: ['Chowkidingee', 'Boiragimoth'] },
    ],
  },
  {
    code: 'BR',
    name: 'Bihar',
    slug: 'bihar',
    cities: [
      { name: 'Patna', slug: 'patna', lat: 25.5941, lng: 85.1376, localities: ['Boring Road', 'Kankarbagh', 'Bailey Road'] },
      { name: 'Gaya', slug: 'gaya', lat: 24.7914, lng: 85.0002, localities: ['AP Colony', 'Bodh Gaya Road'] },
      { name: 'Muzaffarpur', slug: 'muzaffarpur', lat: 26.1209, lng: 85.3647, localities: ['Mithanpura', 'Kalyani'] },
    ],
  },
  {
    code: 'CG',
    name: 'Chhattisgarh',
    slug: 'chhattisgarh',
    cities: [
      { name: 'Raipur', slug: 'raipur', lat: 21.2514, lng: 81.6296, localities: ['Shankar Nagar', 'Naya Raipur', 'Civil Lines'] },
      { name: 'Bilaspur', slug: 'bilaspur', lat: 22.0797, lng: 82.1409, localities: ['Vyapar Vihar', 'Sarkanda'] },
      { name: 'Bhilai', slug: 'bhilai', lat: 21.1938, lng: 81.3509, localities: ['Smriti Nagar', 'Nehru Nagar'] },
    ],
  },
  {
    code: 'GA',
    name: 'Goa',
    slug: 'goa',
    cities: [
      { name: 'Panaji', slug: 'panaji', lat: 15.4909, lng: 73.8278, isPopular: true, localities: ['Dona Paula', 'Miramar', 'Porvorim'] },
      { name: 'Margao', slug: 'margao', lat: 15.2832, lng: 73.9862, localities: ['Fatorda', 'Benaulim'] },
      { name: 'Mapusa', slug: 'mapusa', lat: 15.5937, lng: 73.81, localities: ['Anjuna', 'Assagao'] },
    ],
  },
  {
    code: 'GJ',
    name: 'Gujarat',
    slug: 'gujarat',
    cities: [
      { name: 'Ahmedabad', slug: 'ahmedabad', lat: 23.0225, lng: 72.5714, isPopular: true, localities: ['SG Highway', 'Satellite', 'Bopal'] },
      { name: 'Surat', slug: 'surat', lat: 21.1702, lng: 72.8311, isPopular: true, localities: ['Vesu', 'Adajan', 'Piplod'] },
      { name: 'Vadodara', slug: 'vadodara', lat: 22.3072, lng: 73.1812, localities: ['Alkapuri', 'Gotri', 'Manjalpur'] },
      { name: 'Rajkot', slug: 'rajkot', lat: 22.3039, lng: 70.8022, localities: ['Kalawad Road', 'University Road'] },
    ],
  },
  {
    code: 'HR',
    name: 'Haryana (NCR)',
    slug: 'haryana-ncr',
    cities: [
      { name: 'Gurugram', slug: 'gurugram', lat: 28.4595, lng: 77.0266, isPopular: true, localities: ['Golf Course Road', 'DLF Phase 5', 'Sohna Road'] },
      { name: 'Faridabad', slug: 'faridabad', lat: 28.4089, lng: 77.3178, localities: ['Sector 15', 'Greater Faridabad'] },
      { name: 'Panchkula', slug: 'panchkula', lat: 30.6942, lng: 76.8606, localities: ['Sector 5', 'Sector 20'] },
    ],
  },
  {
    code: 'HP',
    name: 'Himachal Pradesh',
    slug: 'himachal-pradesh',
    cities: [
      { name: 'Shimla', slug: 'shimla', lat: 31.1048, lng: 77.1734, localities: ['New Shimla', 'Sanjauli'] },
      { name: 'Dharamshala', slug: 'dharamshala', lat: 32.219, lng: 76.3234, localities: ['McLeod Ganj', 'Sidhbari'] },
      { name: 'Solan', slug: 'solan', lat: 30.9045, lng: 77.0967, localities: ['Mall Road', 'Kasauli Road'] },
    ],
  },
  {
    code: 'JH',
    name: 'Jharkhand',
    slug: 'jharkhand',
    cities: [
      { name: 'Ranchi', slug: 'ranchi', lat: 23.3441, lng: 85.3096, localities: ['Kanke Road', 'Lalpur', 'Doranda'] },
      { name: 'Jamshedpur', slug: 'jamshedpur', lat: 22.8046, lng: 86.2029, localities: ['Bistupur', 'Sonari'] },
      { name: 'Dhanbad', slug: 'dhanbad', lat: 23.7957, lng: 86.4304, localities: ['Saraidhela', 'Hirapur'] },
    ],
  },
  {
    code: 'KA',
    name: 'Karnataka',
    slug: 'karnataka',
    cities: [
      { name: 'Bengaluru', slug: 'bengaluru', lat: 12.9716, lng: 77.5946, isPopular: true, localities: ['Indiranagar', 'Whitefield', 'Koramangala'] },
      { name: 'Mysuru', slug: 'mysuru', lat: 12.2958, lng: 76.6394, localities: ['Vijayanagar', 'Gokulam', 'JP Nagar'] },
      { name: 'Mangaluru', slug: 'mangaluru', lat: 12.9141, lng: 74.856, localities: ['Kadri', 'Bejai'] },
      { name: 'Hubballi', slug: 'hubballi', lat: 15.3647, lng: 75.124, localities: ['Vidyanagar', 'Keshwapur'] },
    ],
  },
  {
    code: 'KL',
    name: 'Kerala',
    slug: 'kerala',
    cities: [
      { name: 'Kochi', slug: 'kochi', lat: 9.9312, lng: 76.2673, isPopular: true, localities: ['Kakkanad', 'Edappally', 'Marine Drive'] },
      { name: 'Thiruvananthapuram', slug: 'thiruvananthapuram', lat: 8.5241, lng: 76.9366, localities: ['Technopark', 'Kowdiar'] },
      { name: 'Kozhikode', slug: 'kozhikode', lat: 11.2588, lng: 75.7804, localities: ['Hilite City', 'Chevayur'] },
    ],
  },
  {
    code: 'MP',
    name: 'Madhya Pradesh',
    slug: 'madhya-pradesh',
    cities: [
      { name: 'Indore', slug: 'indore', lat: 22.7196, lng: 75.8577, isPopular: true, localities: ['Vijay Nagar', 'Super Corridor', 'AB Road'] },
      { name: 'Bhopal', slug: 'bhopal', lat: 23.2599, lng: 77.4126, localities: ['Arera Colony', 'Kolar Road'] },
      { name: 'Jabalpur', slug: 'jabalpur', lat: 23.1815, lng: 79.9864, localities: ['Vijay Nagar JBP', 'Civil Lines'] },
    ],
  },
  {
    code: 'MH',
    name: 'Maharashtra',
    slug: 'maharashtra',
    cities: [
      { name: 'Mumbai', slug: 'mumbai', lat: 19.076, lng: 72.8777, isPopular: true, localities: ['Bandra West', 'Worli', 'Powai'] },
      { name: 'Pune', slug: 'pune', lat: 18.5204, lng: 73.8567, isPopular: true, localities: ['Baner', 'Kharadi', 'Koregaon Park'] },
      { name: 'Nagpur', slug: 'nagpur', lat: 21.1458, lng: 79.0882, localities: ['Dharampeth', 'MIHAN'] },
      { name: 'Nashik', slug: 'nashik', lat: 19.9975, lng: 73.7898, localities: ['Gangapur Road', 'College Road'] },
    ],
  },
  {
    code: 'MN',
    name: 'Manipur',
    slug: 'manipur',
    cities: [
      { name: 'Imphal', slug: 'imphal', lat: 24.817, lng: 93.9368, localities: ['Lamphelpat', 'Thangal Bazar'] },
    ],
  },
  {
    code: 'ML',
    name: 'Meghalaya',
    slug: 'meghalaya',
    cities: [
      { name: 'Shillong', slug: 'shillong', lat: 25.5788, lng: 91.8933, localities: ['Laitumkhrah', 'Police Bazar'] },
    ],
  },
  {
    code: 'MZ',
    name: 'Mizoram',
    slug: 'mizoram',
    cities: [
      { name: 'Aizawl', slug: 'aizawl', lat: 23.7271, lng: 92.7176, localities: ['Chanmari', 'Zarkawt'] },
    ],
  },
  {
    code: 'NL',
    name: 'Nagaland',
    slug: 'nagaland',
    cities: [
      { name: 'Kohima', slug: 'kohima', lat: 25.6751, lng: 94.1086, localities: ['High School Colony', 'PR Hill'] },
      { name: 'Dimapur', slug: 'dimapur', lat: 25.9091, lng: 93.7266, localities: ['Chumoukedima', 'Purana Bazar'] },
    ],
  },
  {
    code: 'OD',
    name: 'Odisha',
    slug: 'odisha',
    cities: [
      { name: 'Bhubaneswar', slug: 'bhubaneswar', lat: 20.2961, lng: 85.8245, isPopular: true, localities: ['Patia', 'Khandagiri', 'Saheed Nagar'] },
      { name: 'Cuttack', slug: 'cuttack', lat: 20.4625, lng: 85.883, localities: ['CDA Sector 6', 'Badambadi'] },
      { name: 'Rourkela', slug: 'rourkela', lat: 22.2604, lng: 84.8536, localities: ['Civil Township', 'Chhend'] },
    ],
  },
  {
    code: 'PB',
    name: 'Punjab',
    slug: 'punjab',
    cities: [
      { name: 'Mohali', slug: 'mohali', lat: 30.7046, lng: 76.7179, isPopular: true, localities: ['Aerocity', 'Sector 70', 'Sector 82'] },
      { name: 'Ludhiana', slug: 'ludhiana', lat: 30.901, lng: 75.8573, localities: ['Sarabha Nagar', 'Model Town'] },
      { name: 'Amritsar', slug: 'amritsar', lat: 31.634, lng: 74.8723, localities: ['Ranjit Avenue', 'Lawrence Road'] },
    ],
  },
  {
    code: 'RJ',
    name: 'Rajasthan',
    slug: 'rajasthan',
    cities: [
      { name: 'Jaipur', slug: 'jaipur', lat: 26.9124, lng: 75.7873, isPopular: true, localities: ['Vaishali Nagar', 'Malviya Nagar', 'Jagatpura'] },
      { name: 'Udaipur', slug: 'udaipur', lat: 24.5854, lng: 73.7125, localities: ['Fatehpura', 'Hiran Magri'] },
      { name: 'Jodhpur', slug: 'jodhpur', lat: 26.2389, lng: 73.0243, localities: ['Sardarpura', 'Shastri Nagar'] },
    ],
  },
  {
    code: 'SK',
    name: 'Sikkim',
    slug: 'sikkim',
    cities: [
      { name: 'Gangtok', slug: 'gangtok', lat: 27.3314, lng: 88.6138, localities: ['MG Marg', 'Tadong'] },
    ],
  },
  {
    code: 'TN',
    name: 'Tamil Nadu',
    slug: 'tamil-nadu',
    cities: [
      { name: 'Chennai', slug: 'chennai', lat: 13.0827, lng: 80.2707, isPopular: true, localities: ['OMR', 'Adyar', 'Anna Nagar'] },
      { name: 'Coimbatore', slug: 'coimbatore', lat: 11.0168, lng: 76.9558, localities: ['RS Puram', 'Saravanampatti'] },
      { name: 'Madurai', slug: 'madurai', lat: 9.9252, lng: 78.1198, localities: ['KK Nagar', 'Anna Nagar Madurai'] },
    ],
  },
  {
    code: 'TG',
    name: 'Telangana',
    slug: 'telangana',
    cities: [
      { name: 'Hyderabad', slug: 'hyderabad', lat: 17.385, lng: 78.4867, isPopular: true, localities: ['Jubilee Hills', 'Gachibowli', 'Kokapet'] },
      { name: 'Warangal', slug: 'warangal', lat: 17.9689, lng: 79.5941, localities: ['Hanamkonda', 'Kazipet'] },
    ],
  },
  {
    code: 'TR',
    name: 'Tripura',
    slug: 'tripura',
    cities: [
      { name: 'Agartala', slug: 'agartala', lat: 23.8315, lng: 91.2868, localities: ['Kunjaban', 'Krishnanagar'] },
    ],
  },
  {
    code: 'UP',
    name: 'Uttar Pradesh',
    slug: 'uttar-pradesh',
    cities: [
      { name: 'Noida', slug: 'noida', lat: 28.5355, lng: 77.391, isPopular: true, localities: ['Sector 62', 'Sector 150', 'Greater Noida West'] },
      { name: 'Lucknow', slug: 'lucknow', lat: 26.8467, lng: 80.9462, localities: ['Gomti Nagar', 'Hazratganj', 'Shaheed Path'] },
      { name: 'Kanpur', slug: 'kanpur', lat: 26.4499, lng: 80.3319, localities: ['Swaroop Nagar', 'Kakadeo'] },
      { name: 'Varanasi', slug: 'varanasi', lat: 25.3176, lng: 82.9739, localities: ['Sigra', 'Lanka'] },
    ],
  },
  {
    code: 'UK',
    name: 'Uttarakhand',
    slug: 'uttarakhand',
    cities: [
      { name: 'Dehradun', slug: 'dehradun', lat: 30.3165, lng: 78.0322, localities: ['Rajpur Road', 'Sahastradhara Road'] },
      { name: 'Haldwani', slug: 'haldwani', lat: 29.2183, lng: 79.513, localities: ['Kathgodam', 'Nainital Road'] },
    ],
  },
  {
    code: 'WB',
    name: 'West Bengal',
    slug: 'west-bengal',
    cities: [
      { name: 'Kolkata', slug: 'kolkata', lat: 22.5726, lng: 88.3639, isPopular: true, localities: ['Salt Lake', 'New Town', 'Ballygunge'] },
      { name: 'Siliguri', slug: 'siliguri', lat: 26.7271, lng: 88.3953, localities: ['Sevoke Road', 'Matigara'] },
      { name: 'Durgapur', slug: 'durgapur', lat: 23.5204, lng: 87.3119, localities: ['City Centre', 'Bidhannagar'] },
    ],
  },
  // Union Territories
  {
    code: 'AN',
    name: 'Andaman & Nicobar Islands',
    slug: 'andaman-nicobar',
    cities: [{ name: 'Port Blair', slug: 'port-blair', lat: 11.6234, lng: 92.7265, localities: ['Aberdeen Bazar', 'Garacharma'] }],
  },
  {
    code: 'CH',
    name: 'Chandigarh',
    slug: 'chandigarh',
    cities: [{ name: 'Chandigarh', slug: 'chandigarh', lat: 30.7333, lng: 76.7794, isPopular: true, localities: ['Sector 17', 'Sector 22', 'IT Park'] }],
  },
  {
    code: 'DN',
    name: 'Dadra & Nagar Haveli and Daman & Diu',
    slug: 'dnh-dd',
    cities: [
      { name: 'Silvassa', slug: 'silvassa', lat: 20.2763, lng: 73.0083, localities: ['Tokarkhada', 'Amli'] },
      { name: 'Daman', slug: 'daman', lat: 20.3974, lng: 72.8328, localities: ['Nani Daman', 'Moti Daman'] },
    ],
  },
  {
    code: 'DL',
    name: 'Delhi (NCT)',
    slug: 'delhi-nct',
    cities: [{ name: 'New Delhi', slug: 'new-delhi', lat: 28.6139, lng: 77.209, isPopular: true, localities: ['South Extension', 'Vasant Kunj', 'Dwarka'] }],
  },
  {
    code: 'JK',
    name: 'Jammu & Kashmir',
    slug: 'jammu-kashmir',
    cities: [
      { name: 'Srinagar', slug: 'srinagar', lat: 34.0837, lng: 74.7973, localities: ['Rajbagh', 'Lal Chowk'] },
      { name: 'Jammu', slug: 'jammu', lat: 32.7266, lng: 74.857, localities: ['Gandhi Nagar', 'Channi Himmat'] },
    ],
  },
  {
    code: 'LA',
    name: 'Ladakh',
    slug: 'ladakh',
    cities: [{ name: 'Leh', slug: 'leh', lat: 34.1526, lng: 77.5771, localities: ['Main Bazar', 'Choglamsar'] }],
  },
  {
    code: 'LD',
    name: 'Lakshadweep',
    slug: 'lakshadweep',
    cities: [{ name: 'Kavaratti', slug: 'kavaratti', lat: 10.5667, lng: 72.6417, localities: ['Kavaratti Island'] }],
  },
  {
    code: 'PY',
    name: 'Puducherry',
    slug: 'puducherry',
    cities: [{ name: 'Puducherry', slug: 'puducherry', lat: 11.9416, lng: 79.8083, localities: ['White Town', 'Auroville Road'] }],
  },
];
