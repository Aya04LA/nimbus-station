// Fixed-size FIFO that overwrites the oldest item when full.
// Trivial type (no constructor), so `RTC_DATA_ATTR RingBuffer<...> buf;` survives deep
// sleep: a constructor would run again on every wake and empty it. Zero-initialised
// storage is a valid empty buffer.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace nimbus {

template <typename T, uint16_t N>
struct RingBuffer {
  T items[N];
  uint16_t head;   // index of the oldest item
  uint16_t count;

  static constexpr uint16_t capacity() { return N; }
  uint16_t size() const { return count; }
  bool empty() const { return count == 0; }
  bool full() const { return count == N; }
  void clear() { head = 0; count = 0; }

  // Returns true if the oldest item was dropped to make room.
  bool push(const T& v) {
    if (head >= N || count > N) clear();  // corrupt RTC memory after a brown-out
    if (count < N) {
      items[(head + count) % N] = v;
      ++count;
      return false;
    }
    items[head] = v;
    head = (head + 1) % N;
    return true;
  }

  // i = 0 is the oldest item.
  T& at(uint16_t i) { return items[(head + i) % N]; }
  const T& at(uint16_t i) const { return items[(head + i) % N]; }
  const T& oldest() const { return at(0); }
  const T& newest() const { return at(count - 1); }

  bool pop() {
    if (count == 0) return false;
    head = (head + 1) % N;
    --count;
    return true;
  }
};

}  // namespace nimbus
