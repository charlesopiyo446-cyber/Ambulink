import {useState, useEffect} from 'react';
import database from '@react-native-firebase/database';

interface UseFirebaseReturn<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

const useFirebase = <T,>(path: string): UseFirebaseReturn<T> => {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ref = database().ref(path);

    const onValue = ref.on(
      'value',
      snapshot => {
        setData(snapshot.val());
        setLoading(false);
        setError(null);
      },
      err => {
        console.error('Firebase error:', err);
        setError(err.message);
        setLoading(false);
      }
    );

    return () => {
      ref.off('value', onValue);
    };
  }, [path]);

  return {data, loading, error};
};

export default useFirebase;
